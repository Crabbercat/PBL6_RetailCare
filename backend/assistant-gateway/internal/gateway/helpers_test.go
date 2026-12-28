package gateway

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

// dataRoot holds config.json, kb/, prompts/ and contract/ of the Gateway.
var dataRoot = filepath.Join("..", "..")

const testSecret = "test-secret"

func signToken(claims map[string]any, secret, alg string) string {
	enc := func(value any) string { return base64.RawURLEncoding.EncodeToString(Marshal(value)) }
	head, body := enc(map[string]any{"alg": alg, "typ": "JWT"}), enc(claims)
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(head + "." + body))
	return head + "." + body + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

// testData is the data section of the repo config.json, with dataDir set to dir.
func testData(t *testing.T, dir string) DataConfig {
	t.Helper()
	file := fileConfig(t)
	file["dataDir"] = dir
	if dir == "" {
		file["dataDir"] = t.TempDir()
	}
	data, err := LoadDataConfig(map[string]string{}, file)
	if err != nil {
		t.Fatal(err)
	}
	return *data
}

// testTexts are the texts of the prompt version in config.json.
func testTexts(t *testing.T) PromptTexts {
	t.Helper()
	texts, err := LoadPromptTexts(filepath.Join(dataRoot, "prompts"), promptVersion)
	if err != nil {
		t.Fatal(err)
	}
	return texts
}

// testGuard is the leak guard of the repo config.json and its prompt version.
func testGuard(t *testing.T) LeakGuard {
	t.Helper()
	config, err := LoadConfig(secrets, fileConfig(t))
	if err != nil {
		t.Fatal(err)
	}
	return NewLeakGuard(config, testTexts(t))
}

// promptVersion is promptVersion of the repo config.json: tests use the prompts the Gateway ships.
var promptVersion = func() string {
	text, err := os.ReadFile(filepath.Join(dataRoot, "config.json"))
	if err != nil {
		panic(err)
	}
	var config struct {
		PromptVersion string `json:"promptVersion"`
	}
	if err := json.Unmarshal(text, &config); err != nil {
		panic(err)
	}
	return config.PromptVersion
}()

// base is api.basePath of config.json, which the web page uses too; tests call the real path.
const base = "/api/assistant/v1"

func accessTokenExp(userID, roleID int, expIn int64) string {
	return signToken(map[string]any{"sub": strconv.Itoa(userID), "role_id": roleID, "type": "access",
		"exp": time.Now().Unix() + expIn}, testSecret, "HS256")
}

func accessToken(userID, roleID int) string { return accessTokenExp(userID, roleID, 600) }

func ndjson(lines ...any) string {
	var out strings.Builder
	for _, line := range lines {
		out.WriteString(MarshalLine(line))
	}
	return out.String()
}

func okSSE(text string) string {
	return "data: " + string(Marshal(map[string]any{
		"model":   "qwen3:4b-instruct",
		"choices": []any{map[string]any{"delta": map[string]any{"content": text}, "finish_reason": nil}},
	})) + "\n\n" +
		"data: " + string(Marshal(map[string]any{
			"model":   "qwen3:4b-instruct",
			"choices": []any{map[string]any{"delta": map[string]any{}, "finish_reason": "stop"}},
			"usage":   map[string]any{"prompt_tokens": 10, "completion_tokens": 3},
		})) + "\n\n" +
		"data: [DONE]\n\n"
}

func okLines(text string) string {
	return ndjson(
		map[string]any{"message": map[string]any{"role": "assistant", "content": text}, "done": false},
		map[string]any{"message": map[string]any{"role": "assistant", "content": ""}, "done": true, "prompt_eval_count": 10, "eval_count": 3},
	)
}

type llmCall struct {
	Path   string
	Header http.Header
	Body   map[string]any
}

// fakeLLM is an HTTP server standing in for Modal/Ollama; it records every request except /api/show, which it answers
// with its capabilities (no `thinking` unless set) and only counts.
type fakeLLM struct {
	*httptest.Server
	mu           sync.Mutex
	calls        []llmCall
	capabilities []string
	shows        int
}

func newFakeLLM(t *testing.T, respond func(call llmCall, w http.ResponseWriter, r *http.Request)) *fakeLLM {
	t.Helper()
	f := &fakeLLM{}
	f.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		if r.URL.Path == "/api/show" {
			f.mu.Lock()
			f.shows++
			capabilities := append([]string{"completion", "tools"}, f.capabilities...)
			f.mu.Unlock()
			_, _ = w.Write(Marshal(map[string]any{"capabilities": capabilities}))
			return
		}
		call := llmCall{Path: r.URL.Path, Header: r.Header.Clone(), Body: map[string]any{}}
		_ = json.Unmarshal(raw, &call.Body)
		f.mu.Lock()
		f.calls = append(f.calls, call)
		f.mu.Unlock()
		respond(call, w, r)
	}))
	t.Cleanup(f.Close)
	return f
}

// canThink makes the fake report the `thinking` capability.
func (f *fakeLLM) canThink() *fakeLLM {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.capabilities = []string{"thinking"}
	return f
}

func (f *fakeLLM) showCount() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.shows
}

func (f *fakeLLM) Calls() []llmCall {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]llmCall(nil), f.calls...)
}

func okStream(text string) func(llmCall, http.ResponseWriter, *http.Request) {
	return func(_ llmCall, w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = io.WriteString(w, okSSE(text))
	}
}

func fileConfig(t *testing.T) map[string]any {
	t.Helper()
	text, err := os.ReadFile(filepath.Join(dataRoot, "config.json"))
	if err != nil {
		t.Fatal(err)
	}
	var config map[string]any
	if err := json.Unmarshal(text, &config); err != nil {
		t.Fatal(err)
	}
	return config
}

// llmAPI is the content of a chat model file (llm-api/config.json); tests never read the real one.
func llmAPI(baseURL string, apiKey any, model string) map[string]any {
	return map[string]any{"llm": map[string]any{"baseUrl": baseURL, "apiKey": apiKey, "model": model}}
}

// writeLlmAPI writes a chat model file in a temp dir and returns its path.
func writeLlmAPI(t *testing.T, content any) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "config.json")
	if err := os.WriteFile(path, Marshal(content), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

type testApp struct {
	handler http.Handler
	store   *InteractionStore
	config  *Config
	dataDir string
	prompts *PromptBuilder
	llm     *LlmSource
	llmFile string
	stdout  *bytes.Buffer
}

// buildApp builds the Gateway from the repo config.json with top-level overrides, a temp data dir and test secrets;
// the main model is llm.
func buildApp(t *testing.T, overrides map[string]any, llm *fakeLLM, retriever Retriever) *testApp {
	t.Helper()
	dataDir := t.TempDir()
	file := fileConfig(t)
	if cacheSection, ok := file["cache"].(map[string]any); ok {
		cacheSection["enabled"] = false
	}
	file["dataDir"] = dataDir
	file["kbDir"] = filepath.Join(dataRoot, "kb")
	file["promptsDir"] = filepath.Join(dataRoot, "prompts")
	file["toolsFile"] = filepath.Join(dataRoot, "contract", "tools.json")
	// Through JSON, so overrides look like a parsed config.json (numbers as float64).
	var parsed map[string]any
	if err := json.Unmarshal(Marshal(overrides), &parsed); err != nil {
		t.Fatal(err)
	}
	maps.Copy(file, parsed)
	llmURL := "http://127.0.0.1:1"
	if llm != nil {
		llmURL = llm.URL
	}
	llmFile := writeLlmAPI(t, llmAPI(llmURL, "llm-key", "qwen3:4b-instruct"))
	file["llmApiFile"] = llmFile
	env := map[string]string{"JWT_SECRET": testSecret, "LOG_HASH_SECRET": "hash-secret"}
	config, err := LoadConfig(env, file)
	if err != nil {
		t.Fatal(err)
	}
	source, err := OpenLlmSource(config.LlmAPIFile, env)
	if err != nil {
		t.Fatal(err)
	}
	kb, err := LoadKnowledgeBase(config.KBDir, config.Data.KbVersionChars)
	if err != nil {
		t.Fatal(err)
	}
	texts, err := LoadPromptTexts(config.PromptsDir, config.PromptVersion)
	if err != nil {
		t.Fatal(err)
	}
	prompts := NewPromptBuilder(config.PromptsDir, config.PromptVersion, texts, kb, config.Rag.PromptBudgetTokens)
	store, err := NewInteractionStore(config.Data, config.LogHashSecret, config.RetentionDays, time.Now)
	if err != nil {
		t.Fatal(err)
	}
	tools, err := LoadToolContract(config.ToolsFile)
	if err != nil {
		t.Fatal(err)
	}
	now := func() int64 { return time.Now().UnixMilli() }
	client := &http.Client{}
	stdout := &bytes.Buffer{}
	logger := NewStdoutLogger(stdout, time.Now, config.Data.TimestampLayout)
	health := NewLlmHealth(source.Current, config.Health, config.FallbackLLM != nil, client, now)
	source.OnChange = func(LlmTarget) { health.Reset() }
	respCache := NewResponseCache(config.Cache)
	t.Cleanup(func() { _ = respCache.Close() })
	handler := NewHandler(Deps{Config: config, LLM: source, Prompts: prompts, Store: store, Tools: tools, Retriever: retriever, Cache: respCache, Health: health, Client: client, Logger: logger, Now: now})
	return &testApp{handler: handler, store: store, config: config, dataDir: dataDir, prompts: prompts, llm: source, llmFile: llmFile, stdout: stdout}
}

func (a *testApp) do(method, path, token string, body any, headers map[string]string) *httptest.ResponseRecorder {
	var reader io.Reader
	if body != nil {
		reader = bytes.NewReader(Marshal(body))
	}
	request := httptest.NewRequest(method, path, reader)
	if token != "" {
		request.Header.Set("Authorization", "Bearer "+token)
	}
	if body != nil {
		request.Header.Set("Content-Type", "application/json")
	}
	for key, value := range headers {
		request.Header.Set(key, value)
	}
	recorder := httptest.NewRecorder()
	a.handler.ServeHTTP(recorder, request)
	return recorder
}

func (a *testApp) chat(token string, body any, headers map[string]string) *httptest.ResponseRecorder {
	merged := map[string]string{"X-Conversation-Id": "conv-1"}
	maps.Copy(merged, headers)
	return a.do(http.MethodPost, base+"/chat", token, body, merged)
}

func userMessage(content string) map[string]any {
	return map[string]any{"role": "user", "content": content}
}

func decodeJSON(t *testing.T, recorder *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	var body map[string]any
	if err := json.Unmarshal(recorder.Body.Bytes(), &body); err != nil {
		t.Fatalf("not JSON: %q", recorder.Body.String())
	}
	return body
}

// waitFor polls until check passes; for work the Gateway does in the background.
func waitFor(t *testing.T, check func() bool) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for !check() {
		if time.Now().After(deadline) {
			t.Fatal("waitFor timed out")
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func readLog(t *testing.T, dir, prefix string) []map[string]any {
	t.Helper()
	entries, _ := os.ReadDir(dir)
	var records []map[string]any
	for _, entry := range entries {
		if !strings.HasPrefix(entry.Name(), prefix) {
			continue
		}
		text, _ := os.ReadFile(filepath.Join(dir, entry.Name()))
		for _, line := range strings.Split(strings.TrimSpace(string(text)), "\n") {
			var record map[string]any
			if json.Unmarshal([]byte(line), &record) == nil {
				records = append(records, record)
			}
		}
	}
	return records
}

// jsonBody decodes a JSON response body.
func jsonBody(t *testing.T, response *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	var body map[string]any
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
		t.Fatalf("not JSON: %s", response.Body)
	}
	return body
}

// jsonRoundTrip copies a value through JSON (deep copy, numbers as float64).
func jsonRoundTrip(value any, into any) error { return json.Unmarshal(Marshal(value), into) }
