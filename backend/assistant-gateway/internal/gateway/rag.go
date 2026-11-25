package gateway

// MVP-b (detailed-spec 4.3): retrieval at the Gateway, so raw KB documents never reach the browser.

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"unicode"
	"unicode/utf16"
)

// Chunk is one piece of a KB document.
type Chunk struct {
	ID       string
	Title    string
	Audience Audience
	Text     string
}

// ScoredChunk is a chunk with its similarity to the question.
type ScoredChunk struct {
	Chunk
	Score float64
}

// Embedder turns texts into vectors (Ollama /api/embed); one vector per input, same order.
type Embedder func(ctx context.Context, inputs []string) ([][]float64, error)

// textLength is JavaScript's String.length (UTF-16 code units), so token estimates and chunks match the TS Gateway.
func textLength(text string) int { return len(utf16.Encode([]rune(text))) }

// EstimateTokens is a rough token count for Vietnamese text with a multilingual tokenizer: about 3 characters per token.
func EstimateTokens(text string) int { return int(math.Ceil(float64(textLength(text)) / 3)) }

// splitSections splits a document before each markdown heading line (`\n` followed by 1–6 `#` and whitespace).
func splitSections(body string) []string {
	var sections []string
	start := 0
	for i := 0; i < len(body); i++ {
		if body[i] != '\n' {
			continue
		}
		hashes := 0
		for i+1+hashes < len(body) && body[i+1+hashes] == '#' {
			hashes++
		}
		if hashes >= 1 && hashes <= 6 && i+1+hashes < len(body) && isSpace(body[i+1+hashes:]) {
			sections = append(sections, body[start:i])
			start = i + 1
		}
	}
	return append(sections, body[start:])
}

func isSpace(rest string) bool {
	for _, r := range rest {
		return unicode.IsSpace(r)
	}
	return false
}

// ChunkDocs splits documents by markdown heading, then windows long sections with overlap (sizes in tokens).
func ChunkDocs(docs []KbDoc, chunkTokens, overlapTokens int) []Chunk {
	size := chunkTokens * 3
	step := max(1, size-overlapTokens*3)
	var chunks []Chunk
	for _, doc := range docs {
		s := 0
		for _, raw := range splitSections(doc.Body) {
			section := strings.TrimSpace(raw)
			if section == "" {
				continue
			}
			units := utf16.Encode([]rune(section))
			for p, from := 0, 0; from < len(units); p, from = p+1, from+step {
				to := min(from+size, len(units))
				chunks = append(chunks, Chunk{
					ID: fmt.Sprintf("%s#%d.%d", doc.Path, s, p), Title: doc.Title, Audience: doc.Audience,
					Text: string(utf16.Decode(units[from:to])),
				})
				if from+size >= len(units) {
					break
				}
			}
			s++
		}
	}
	return chunks
}

// Cosine is the cosine similarity of two vectors (0 when either is zero).
func Cosine(a, b []float64) float64 {
	var dot, na, nb float64
	for i := range a {
		dot += a[i] * b[i]
		na += a[i] * a[i]
		nb += b[i] * b[i]
	}
	if na == 0 || nb == 0 {
		return 0
	}
	return dot / math.Sqrt(na*nb)
}

// EmbeddingCache keeps KB chunk vectors on disk, keyed by sha256 of the embedding model and the chunk text, so a
// restart or a KB reload embeds only new or edited chunks; another model never reuses them. Only KB text is cached,
// never user questions. One .json file (not .jsonl): the log retention and `delete-user` jobs process every *.jsonl
// of the data dir.
type EmbeddingCache struct {
	file    string
	model   string
	entries map[string][]float64
}

// NewEmbeddingCache loads the cache file if there is one; an unreadable file is reported and ignored, since
// re-embedding is the real path, not placeholder data.
func NewEmbeddingCache(file, model string) *EmbeddingCache {
	cache := &EmbeddingCache{file: file, model: model, entries: map[string][]float64{}}
	text, err := os.ReadFile(file)
	if err != nil {
		return cache
	}
	if err := json.Unmarshal(text, &cache.entries); err != nil {
		log.Printf("[rag] %s unreadable, embedding the KB again: %v", file, err)
		cache.entries = map[string][]float64{}
	}
	return cache
}

func (c *EmbeddingCache) key(text string) string {
	sum := sha256.Sum256([]byte(c.model + "\x00" + text))
	return hex.EncodeToString(sum[:])
}

// Get returns the cached vector of a chunk text.
func (c *EmbeddingCache) Get(text string) []float64 {
	if vector := c.entries[c.key(text)]; len(vector) > 0 {
		return vector
	}
	return nil
}

// Replace keeps exactly the given texts' vectors, so chunks removed from the KB leave the file too.
func (c *EmbeddingCache) Replace(texts []string, vectors [][]float64) error {
	c.entries = make(map[string][]float64, len(texts))
	for i, text := range texts {
		c.entries[c.key(text)] = vectors[i]
	}
	if err := os.MkdirAll(filepath.Dir(c.file), 0o755); err != nil {
		return err
	}
	data, err := json.Marshal(c.entries)
	if err != nil {
		return err
	}
	if err := os.WriteFile(c.file+".tmp", data, 0o644); err != nil {
		return err
	}
	return os.Rename(c.file+".tmp", c.file)
}

// KbIndex holds the vectors of every chunk, in memory.
type KbIndex struct {
	chunks  []Chunk
	vectors [][]float64
}

// Size is the number of chunks.
func (i *KbIndex) Size() int { return len(i.chunks) }

// BuildIndex embeds every chunk not in the cache (cache may be nil).
func BuildIndex(ctx context.Context, chunks []Chunk, embed Embedder, cache *EmbeddingCache, embedBatch int) (*KbIndex, error) {
	texts := make([]string, len(chunks))
	vectors := make([][]float64, len(chunks))
	var missing []int
	for i, chunk := range chunks {
		texts[i] = chunk.Title + "\n" + chunk.Text
		if cache != nil {
			vectors[i] = cache.Get(texts[i])
		}
		if vectors[i] == nil {
			missing = append(missing, i)
		}
	}
	for from := 0; from < len(missing); from += embedBatch {
		batch := missing[from:min(from+embedBatch, len(missing))]
		inputs := make([]string, len(batch))
		for j, index := range batch {
			inputs[j] = texts[index]
		}
		embedded, err := embed(ctx, inputs)
		if err != nil {
			return nil, err
		}
		for j, index := range batch {
			vectors[index] = embedded[j]
		}
	}
	if cache != nil {
		if err := cache.Replace(texts, vectors); err != nil {
			log.Printf("[rag] cannot write the embedding cache: %v", err)
		}
	}
	return &KbIndex{chunks: chunks, vectors: vectors}, nil
}

// Search returns the top-k chunks the role may read, at or above minScore; empty means "no document" (MVP-06).
func (i *KbIndex) Search(query []float64, role UserRole, topK int, minScore float64) []ScoredChunk {
	var scored []ScoredChunk
	for n, chunk := range i.chunks {
		score := Cosine(query, i.vectors[n])
		if (chunk.Audience == "ALL" || string(chunk.Audience) == string(role)) && score >= minScore {
			scored = append(scored, ScoredChunk{Chunk: chunk, Score: score})
		}
	}
	sort.SliceStable(scored, func(a, b int) bool { return scored[a].Score > scored[b].Score })
	if len(scored) > topK {
		scored = scored[:topK]
	}
	return scored
}

// Retriever finds the KB chunks for a question; asked only for roles whose KB no longer fits the prompt.
type Retriever interface {
	Retrieve(ctx context.Context, role UserRole, query string) ([]ScoredChunk, error)
}

type indexBuild struct {
	done  chan struct{}
	index *KbIndex
}

// KbRetriever builds the index lazily and keeps retrying after failures (the embedding model may still be loading),
// so a Gateway started before Ollama recovers on its own.
type KbRetriever struct {
	mu         sync.Mutex
	docs       []KbDoc
	embed      Embedder
	options    RagConfig
	now        func() int64
	cache      *EmbeddingCache
	index      *KbIndex
	building   *indexBuild
	failedAt   int64
	failed     bool
	generation int
}

// NewKbRetriever creates a retriever; now returns milliseconds and cache may be nil.
func NewKbRetriever(docs []KbDoc, embed Embedder, options RagConfig, now func() int64, cache *EmbeddingCache) *KbRetriever {
	return &KbRetriever{docs: docs, embed: embed, options: options, now: now, cache: cache}
}

// Reload switches to a new KB; the index is rebuilt on the next use.
func (r *KbRetriever) Reload(docs []KbDoc) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.docs, r.index, r.failed = docs, nil, false
	r.building = nil
	r.generation++
}

func (r *KbRetriever) ensureIndex(ctx context.Context) *KbIndex {
	r.mu.Lock()
	if r.index != nil {
		defer r.mu.Unlock()
		return r.index
	}
	if r.failed && r.now()-r.failedAt < int64(r.options.RetryMs) {
		r.mu.Unlock()
		return nil
	}
	build := r.building
	if build == nil {
		build = &indexBuild{done: make(chan struct{})}
		r.building = build
		docs, generation := r.docs, r.generation
		go func() {
			// A build outlives the request that started it: other requests wait for it too.
			index, err := BuildIndex(context.WithoutCancel(ctx), ChunkDocs(docs, r.options.ChunkTokens, r.options.OverlapTokens), r.embed, r.cache, r.options.EmbedBatch)
			r.mu.Lock()
			if generation == r.generation {
				if err != nil {
					r.failed, r.failedAt = true, r.now()
					log.Printf("[rag] index build failed %v", err)
				} else {
					r.index, r.failed = index, false
				}
				r.building = nil
			}
			build.index = index
			r.mu.Unlock()
			close(build.done)
		}()
	}
	r.mu.Unlock()
	select {
	case <-build.done:
		return build.index
	case <-ctx.Done():
		return nil
	}
}

// Warm builds the index at startup; failures are retried on the next request.
func (r *KbRetriever) Warm(ctx context.Context) { r.ensureIndex(ctx) }

// Retrieve returns the chunks for the question, or none when the index cannot be built.
func (r *KbRetriever) Retrieve(ctx context.Context, role UserRole, query string) ([]ScoredChunk, error) {
	index := r.ensureIndex(ctx)
	if index == nil || strings.TrimSpace(query) == "" {
		return nil, nil
	}
	vectors, err := r.embed(ctx, []string{query})
	if err != nil {
		return nil, err
	}
	return index.Search(vectors[0], role, r.options.TopK, r.options.MinScore), nil
}
