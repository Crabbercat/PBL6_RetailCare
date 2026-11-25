package gateway

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"
	"unicode"
)

// fakeEmbed is a bag of words over a fixed vocabulary: enough to rank chunks deterministically.
var vocab = []string{"bảo", "hành", "giá", "phí", "trạng", "thái", "mật", "khẩu", "giờ", "mở", "cửa"}

func fakeEmbed(_ context.Context, inputs []string) ([][]float64, error) {
	vectors := make([][]float64, len(inputs))
	for i, text := range inputs {
		words := strings.FieldsFunc(strings.ToLower(text), func(r rune) bool { return !unicode.IsLetter(r) })
		vector := make([]float64, len(vocab))
		for j, word := range vocab {
			for _, w := range words {
				if w == word {
					vector[j]++
				}
			}
		}
		vectors[i] = vector
	}
	return vectors, nil
}

func doc(path, body string, audience Audience) KbDoc {
	return KbDoc{Path: path, Title: path, Audience: audience, Body: body}
}

var ragDocs = []KbDoc{
	doc("policy.md", "# Bảo hành\nĐiều kiện bảo hành 12 tháng.\n\n# Phí\nGiá kiểm tra là 0 đồng, phí sửa theo báo giá.", "ALL"),
	doc("hours.md", "# Giờ mở cửa\nCửa hàng mở cửa 8 giờ tới 21 giờ.", "ALL"),
	doc("tech.md", "# Trạng thái\nBảng trạng thái nội bộ cho kỹ thuật viên.", "TECHNICIAN"),
}

var ragOptions = RagConfig{ChunkTokens: 400, OverlapTokens: 50, TopK: 4, MinScore: 0.3, RetryMs: 1000, EmbedBatch: 16}

func ids(chunks []ScoredChunk) []string {
	out := []string{}
	for _, chunk := range chunks {
		out = append(out, chunk.ID)
	}
	return out
}

func embedOne(text string) []float64 {
	vectors, _ := fakeEmbed(context.Background(), []string{text})
	return vectors[0]
}

func TestChunkingByHeadingWithOverlap(t *testing.T) {
	var got []string
	for _, chunk := range ChunkDocs(ragDocs, 400, 50) {
		got = append(got, chunk.ID)
	}
	if !slices.Equal(got, []string{"policy.md#0.0", "policy.md#1.0", "hours.md#0.0", "tech.md#0.0"}) {
		t.Errorf("ids %v", got)
	}
	long := ChunkDocs([]KbDoc{doc("long.md", strings.Repeat("a", 3000), "ALL")}, 400, 50)
	if len(long) != 3 || len(long[0].Text) != 1200 || long[1].Text[:150] != long[0].Text[len(long[0].Text)-150:] {
		t.Errorf("long chunks %d", len(long))
	}
}

func TestIndexRanksFiltersByRoleAndDropsWeakMatches(t *testing.T) {
	index, err := BuildIndex(context.Background(), ChunkDocs(ragDocs, 400, 50), fakeEmbed, nil, 16)
	if err != nil {
		t.Fatal(err)
	}
	if got := ids(index.Search(embedOne("giá phí sửa bao nhiêu"), Customer, 4, 0.3)); !slices.Equal(got, []string{"policy.md#1.0"}) {
		t.Errorf("price %v", got)
	}
	status := embedOne("trạng thái")
	if got := ids(index.Search(status, Customer, 4, 0.3)); len(got) != 0 {
		t.Errorf("customer saw technician docs %v", got)
	}
	if got := ids(index.Search(status, Technician, 4, 0.3)); !slices.Equal(got, []string{"tech.md#0.0"}) {
		t.Errorf("technician %v", got)
	}
	if got := ids(index.Search(embedOne("mật khẩu"), Technician, 4, 0.3)); len(got) != 0 {
		t.Errorf("unrelated %v", got)
	}
}

func silenceLog(t *testing.T) *bytes.Buffer {
	t.Helper()
	var buffer bytes.Buffer
	log.SetOutput(&buffer)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })
	return &buffer
}

func TestRetrieverRetriesAfterAFailureNotOnEveryRequest(t *testing.T) {
	silenceLog(t)
	var clock int64
	calls := 0
	var mu sync.Mutex
	flaky := func(ctx context.Context, inputs []string) ([][]float64, error) {
		mu.Lock()
		calls++
		first := calls == 1
		mu.Unlock()
		if first {
			return nil, errors.New("model loading")
		}
		return fakeEmbed(ctx, inputs)
	}
	retriever := NewKbRetriever(ragDocs, flaky, ragOptions, func() int64 { return clock }, nil)
	ctx := context.Background()
	if got, _ := retriever.Retrieve(ctx, Customer, "giá"); len(got) != 0 {
		t.Fatal("results without an index")
	}
	clock = 500
	if got, _ := retriever.Retrieve(ctx, Customer, "giá"); len(got) != 0 || calls != 1 {
		t.Fatalf("retried too early: %d calls", calls)
	}
	clock = 1500
	if got, _ := retriever.Retrieve(ctx, Customer, "giá phí"); !slices.Equal(ids(got), []string{"policy.md#1.0"}) {
		t.Errorf("after retry %v", ids(got))
	}
}

type countingEmbedder struct {
	mu   sync.Mutex
	seen []string
}

func (c *countingEmbedder) embed(ctx context.Context, inputs []string) ([][]float64, error) {
	c.mu.Lock()
	c.seen = append(c.seen, inputs...)
	c.mu.Unlock()
	return fakeEmbed(ctx, inputs)
}

func cacheFile(t *testing.T) string {
	return filepath.Join(t.TempDir(), "data", "embedding-cache.json")
}

func cacheEntries(t *testing.T, file string) int {
	t.Helper()
	text, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	var entries map[string]any
	if err := json.Unmarshal(text, &entries); err != nil {
		t.Fatal(err)
	}
	return len(entries)
}

func TestEmbeddingCacheReusesVectorsAfterARestart(t *testing.T) {
	file := cacheFile(t)
	first := &countingEmbedder{}
	fresh, _ := BuildIndex(context.Background(), ChunkDocs(ragDocs, 400, 50), first.embed, NewEmbeddingCache(file, "bge-m3"), 16)
	if len(first.seen) != 4 || cacheEntries(t, file) != 4 {
		t.Fatalf("first build: %d embedded, %d cached", len(first.seen), cacheEntries(t, file))
	}
	second := &countingEmbedder{}
	cached, _ := BuildIndex(context.Background(), ChunkDocs(ragDocs, 400, 50), second.embed, NewEmbeddingCache(file, "bge-m3"), 16)
	if len(second.seen) != 0 {
		t.Errorf("re-embedded %v", second.seen)
	}
	query := embedOne("giá phí sửa bao nhiêu")
	if !reflect.DeepEqual(cached.Search(query, Customer, 4, 0.3), fresh.Search(query, Customer, 4, 0.3)) {
		t.Error("cached index ranks differently")
	}
}

func TestEmbeddingCacheEmbedsOnlyEditedChunksAndForgetsRemovedOnes(t *testing.T) {
	file := cacheFile(t)
	_, _ = BuildIndex(context.Background(), ChunkDocs(ragDocs, 400, 50), fakeEmbed, NewEmbeddingCache(file, "bge-m3"), 16)
	edited := []KbDoc{doc("hours.md", "# Giờ mở cửa\nCửa hàng mở cửa 7 giờ tới 22 giờ.", "ALL"), ragDocs[2]}
	run := &countingEmbedder{}
	_, _ = BuildIndex(context.Background(), ChunkDocs(edited, 400, 50), run.embed, NewEmbeddingCache(file, "bge-m3"), 16)
	if !slices.Equal(run.seen, []string{"hours.md\n# Giờ mở cửa\nCửa hàng mở cửa 7 giờ tới 22 giờ."}) || cacheEntries(t, file) != 2 {
		t.Errorf("embedded %q, cached %d", run.seen, cacheEntries(t, file))
	}
}

func TestEmbeddingCacheNeverReusesAnotherModel(t *testing.T) {
	file := cacheFile(t)
	_, _ = BuildIndex(context.Background(), ChunkDocs(ragDocs, 400, 50), fakeEmbed, NewEmbeddingCache(file, "bge-m3"), 16)
	run := &countingEmbedder{}
	_, _ = BuildIndex(context.Background(), ChunkDocs(ragDocs, 400, 50), run.embed, NewEmbeddingCache(file, "nomic-embed-text"), 16)
	if len(run.seen) != 4 {
		t.Errorf("embedded %d", len(run.seen))
	}
}

func TestEmbeddingCacheEmbedsAgainWhenTheFileIsUnreadable(t *testing.T) {
	logs := silenceLog(t)
	file := cacheFile(t)
	_ = os.MkdirAll(filepath.Dir(file), 0o755)
	_ = os.WriteFile(file, []byte("{broken"), 0o644)
	run := &countingEmbedder{}
	_, _ = BuildIndex(context.Background(), ChunkDocs(ragDocs, 400, 50), run.embed, NewEmbeddingCache(file, "bge-m3"), 16)
	if !strings.Contains(logs.String(), "unreadable") || len(run.seen) != 4 || cacheEntries(t, file) != 4 {
		t.Errorf("log %q embedded %d", logs.String(), len(run.seen))
	}
}

func TestEmbeddingCacheNeverStoresUserQuestions(t *testing.T) {
	file := cacheFile(t)
	retriever := NewKbRetriever(ragDocs, fakeEmbed, ragOptions, func() int64 { return 0 }, NewEmbeddingCache(file, "bge-m3"))
	got, _ := retriever.Retrieve(context.Background(), Customer, "giá phí")
	if !slices.Equal(ids(got), []string{"policy.md#1.0"}) {
		t.Errorf("results %v", ids(got))
	}
	_, _ = retriever.Retrieve(context.Background(), Customer, "mật khẩu của tôi là 1234")
	text, _ := os.ReadFile(file)
	if cacheEntries(t, file) != 4 || strings.Contains(string(text), "1234") {
		t.Error("user question cached")
	}
}

func TestEmbedCallsOllama(t *testing.T) {
	llm := newFakeLLM(t, func(_ llmCall, w http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(w, `{"embeddings":[[1,0],[0,1]]}`)
	})
	vectors, err := Embed(context.Background(), &http.Client{}, EmbedTarget{LlmTarget: LlmTarget{BaseURL: llm.URL, Model: "bge-m3", APIKey: "k"}, TimeoutMs: 1000}, []string{"a", "b"})
	if err != nil || !reflect.DeepEqual(vectors, [][]float64{{1, 0}, {0, 1}}) {
		t.Fatalf("vectors %v %v", vectors, err)
	}
	call := llm.Calls()[0]
	if call.Path != "/api/embed" || call.Body["model"] != "bge-m3" || !reflect.DeepEqual(call.Body["input"], []any{"a", "b"}) || call.Header.Get("Authorization") != "Bearer k" {
		t.Errorf("call %v", call)
	}
}

func TestPromptStuffsTheKBWhileItFitsAndRetrievesPastIt(t *testing.T) {
	kb := &KnowledgeBase{Docs: ragDocs, Version: "v"}
	if NewPromptBuilder(promptsDir, promptVersion, testTexts(t), kb, 3500).UsesRag(Customer) {
		t.Error("RAG while the KB fits")
	}
	small := NewPromptBuilder(promptsDir, promptVersion, testTexts(t), kb, 10)
	if !small.UsesRag(Customer) {
		t.Fatal("no RAG past the budget")
	}
	prompt, _ := small.Build(Customer, LevelMVP, []ScoredChunk{{Chunk: ChunkDocs(ragDocs, 400, 50)[1], Score: 0.9}})
	if !strings.Contains(prompt, "Giá kiểm tra là 0 đồng") || strings.Contains(prompt, "Điều kiện bảo hành 12 tháng") {
		t.Error("wrong documents in the prompt")
	}
	if empty, _ := small.Build(Customer, LevelMVP, nil); !strings.Contains(empty, "Không tìm thấy tài liệu liên quan") {
		t.Error("no 'not found' note")
	}
	// The stable prefix comes first so Ollama can reuse its cache.
	if strings.Index(prompt, "# Tài liệu tham khảo") > strings.Index(prompt, "Giá kiểm tra") {
		t.Error("retrieved chunks before the stable prefix")
	}
}

type stubRetriever struct {
	mu      sync.Mutex
	queries []string
	result  []ScoredChunk
	err     error
}

func (s *stubRetriever) Retrieve(_ context.Context, role UserRole, query string) ([]ScoredChunk, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.queries = append(s.queries, string(role)+":"+query)
	return s.result, s.err
}

var smallBudget = map[string]any{"rag": map[string]any{"promptBudgetTokens": 10, "chunkTokens": 400, "overlapTokens": 50, "topK": 4, "minScore": 0.45, "retryMs": 60000, "embedBatch": 16}}

func TestChatRetrievesForTheLatestUserMessageAndLogsTheChunks(t *testing.T) {
	llm := newFakeLLM(t, okStream("Phí kiểm tra là 0 đồng."))
	retriever := &stubRetriever{result: []ScoredChunk{{Chunk: Chunk{ID: "kb#1", Title: "Phí", Audience: "ALL", Text: "Giá kiểm tra là 0 đồng."}, Score: 0.8}}}
	app := buildApp(t, smallBudget, llm, retriever)
	app.do(http.MethodPut, base+"/consent", customerToken, map[string]any{"granted": true}, nil)
	app.chat(customerToken, map[string]any{"messages": []any{userMessage("chào"), map[string]any{"role": "assistant", "content": "Chào bạn"}, userMessage("phí kiểm tra?")}}, nil)
	if !slices.Equal(retriever.queries, []string{"CUSTOMER:phí kiểm tra?"}) {
		t.Errorf("queries %v", retriever.queries)
	}
	system := llm.Calls()[0].Body["messages"].([]any)[0].(map[string]any)["content"].(string)
	if !strings.Contains(system, "Giá kiểm tra là 0 đồng.") {
		t.Error("retrieved chunk not in the prompt")
	}
	calls := readLog(t, app.dataDir, "llm_calls")
	if got := calls[0]["kb_chunks"]; !reflect.DeepEqual(got, []any{map[string]any{"id": "kb#1", "score": 0.8}}) {
		t.Errorf("kb_chunks %v", got)
	}
}

func TestChatAnswersWithoutDocumentsWhenRetrievalFails(t *testing.T) {
	silenceLog(t)
	llm := newFakeLLM(t, okStream("x"))
	app := buildApp(t, smallBudget, llm, &stubRetriever{err: errors.New("embed down")})
	if got := app.chat(customerToken, map[string]any{"messages": []any{userMessage("phí?")}}, nil).Code; got != 200 {
		t.Fatalf("status %d", got)
	}
	if system := llm.Calls()[0].Body["messages"].([]any)[0].(map[string]any)["content"].(string); !strings.Contains(system, "Không tìm thấy tài liệu liên quan") {
		t.Error("no 'not found' note")
	}
}

func TestChatDoesNotRetrieveWhileTheKBFits(t *testing.T) {
	retriever := &stubRetriever{}
	app := buildApp(t, nil, newFakeLLM(t, okStream("x")), retriever)
	app.chat(customerToken, map[string]any{"messages": []any{userMessage("phí?")}}, nil)
	if len(retriever.queries) != 0 {
		t.Errorf("retrieved %v", retriever.queries)
	}
}
