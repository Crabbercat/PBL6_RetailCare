package gateway

import (
	"bufio"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
)

const maxPooledRedisConns = 16

// CachedReply is the JSON payload stored in Redis for an exact-match cache entry.
type CachedReply struct {
	Model        string       `json:"model"`
	FeatureLevel FeatureLevel `json:"feature_level"`
	Content      string       `json:"content"`
	LeakBlocked  bool         `json:"leak_blocked,omitempty"`
	PromptTokens *int         `json:"prompt_tokens,omitempty"`
	OutputTokens *int         `json:"output_tokens,omitempty"`
	CachedAt     string       `json:"cached_at"`
}

// CacheKeyInput captures every dimension that determines an assistant reply so different roles, models,
// feature levels, prompts, KB versions, or conversation histories never collide.
type CacheKeyInput struct {
	Role          UserRole
	FeatureLevel  FeatureLevel
	ToolsOff      bool
	Model         string
	PromptVersion string
	KBVersion     string
	PromptHash    string
	Messages      []clientMessage
}

// HasToolHistory reports whether any message in the conversation is a tool result or carries tool_calls.
func HasToolHistory(messages []clientMessage) bool {
	for _, m := range messages {
		if m.Role == "tool" {
			return true
		}
		trimmed := strings.TrimSpace(string(m.ToolCalls))
		if trimmed != "" && trimmed != "null" && trimmed != "[]" {
			return true
		}
	}
	return false
}

// NormalizeCacheText collapses whitespace runs to a single space and lowercases text for exact-match keys.
func NormalizeCacheText(text string) string {
	return strings.ToLower(strings.Join(strings.Fields(text), " "))
}

// HashPrompt returns a short hex SHA-256 digest of a system prompt string.
func HashPrompt(system string) string {
	sum := sha256.Sum256([]byte(system))
	return hex.EncodeToString(sum[:16])
}

// BuildCacheKey computes the Redis key (<prefix><sha256>) and a 12-char short hash for logging.
func BuildCacheKey(prefix string, in CacheKeyInput) (string, string) {
	var b strings.Builder
	b.WriteString("v1\x00")
	b.WriteString(string(in.Role))
	b.WriteByte(0)
	b.WriteString(string(in.FeatureLevel))
	b.WriteByte(0)
	if in.ToolsOff {
		b.WriteString("tools:off")
	} else {
		b.WriteString("tools:on")
	}
	b.WriteByte(0)
	b.WriteString(in.Model)
	b.WriteByte(0)
	b.WriteString(in.PromptVersion)
	b.WriteByte(0)
	b.WriteString(in.KBVersion)
	b.WriteByte(0)
	b.WriteString(in.PromptHash)
	for _, msg := range in.Messages {
		b.WriteByte(0)
		b.WriteString(msg.Role)
		b.WriteByte(':')
		b.WriteString(NormalizeCacheText(msg.Content))
	}
	sum := sha256.Sum256([]byte(b.String()))
	hexHash := hex.EncodeToString(sum[:])
	return prefix + hexHash, hexHash[:12]
}

// ShortCacheKey extracts up to 12 characters of the key suffix after prefix for structured logs.
func ShortCacheKey(prefix, fullKey string) string {
	trimmed := strings.TrimPrefix(fullKey, prefix)
	if len(trimmed) > 12 {
		return trimmed[:12]
	}
	return trimmed
}

type redisConn struct {
	conn net.Conn
	r    *bufio.Reader
}

func (c *redisConn) close() {
	_ = c.conn.Close()
}

type respReply struct {
	str   string
	num   int64
	isNil bool
}

// ResponseCache is a lightweight pure-stdlib RESP2 Redis client for exact-match response caching.
type ResponseCache struct {
	cfg  CacheConfig
	mu   sync.Mutex
	idle []*redisConn
}

// NewResponseCache creates a Redis-backed exact-match response cache configured by cfg.
func NewResponseCache(cfg CacheConfig) *ResponseCache {
	return &ResponseCache{cfg: cfg}
}

// Close closes any pooled idle Redis connections.
func (c *ResponseCache) Close() error {
	if c == nil {
		return nil
	}
	c.mu.Lock()
	conns := c.idle
	c.idle = nil
	c.mu.Unlock()
	for _, rc := range conns {
		rc.close()
	}
	return nil
}

func (c *ResponseCache) popIdle() *redisConn {
	c.mu.Lock()
	defer c.mu.Unlock()
	n := len(c.idle)
	if n == 0 {
		return nil
	}
	rc := c.idle[n-1]
	c.idle = c.idle[:n-1]
	return rc
}

func (c *ResponseCache) putIdle(rc *redisConn) {
	c.mu.Lock()
	if len(c.idle) >= maxPooledRedisConns {
		c.mu.Unlock()
		rc.close()
		return
	}
	c.idle = append(c.idle, rc)
	c.mu.Unlock()
}

func (c *ResponseCache) applyDeadline(ctx context.Context, conn net.Conn) error {
	deadline := time.Now().Add(time.Duration(c.cfg.IOTimeoutMs) * time.Millisecond)
	if ctxDeadline, ok := ctx.Deadline(); ok && ctxDeadline.Before(deadline) {
		deadline = ctxDeadline
	}
	return conn.SetDeadline(deadline)
}

func (c *ResponseCache) dial(ctx context.Context) (*redisConn, error) {
	dialer := net.Dialer{Timeout: time.Duration(c.cfg.DialTimeoutMs) * time.Millisecond}
	conn, err := dialer.DialContext(ctx, "tcp", c.cfg.RedisAddr)
	if err != nil {
		return nil, err
	}
	rc := &redisConn{conn: conn, r: bufio.NewReaderSize(conn, 16*1024)}
	if c.cfg.RedisPassword != "" {
		if _, err := c.roundTrip(ctx, rc, "AUTH", c.cfg.RedisPassword); err != nil {
			rc.close()
			return nil, err
		}
	}
	if c.cfg.RedisDB > 0 {
		if _, err := c.roundTrip(ctx, rc, "SELECT", strconv.Itoa(c.cfg.RedisDB)); err != nil {
			rc.close()
			return nil, err
		}
	}
	return rc, nil
}

func encodeRESPCommand(args ...string) []byte {
	var b strings.Builder
	b.WriteByte('*')
	b.WriteString(strconv.Itoa(len(args)))
	b.WriteString("\r\n")
	for _, arg := range args {
		b.WriteByte('$')
		b.WriteString(strconv.Itoa(len(arg)))
		b.WriteString("\r\n")
		b.WriteString(arg)
		b.WriteString("\r\n")
	}
	return []byte(b.String())
}

func readRESPReply(r *bufio.Reader) (respReply, error) {
	line, err := r.ReadString('\n')
	if err != nil {
		return respReply{}, err
	}
	if len(line) < 3 || !strings.HasSuffix(line, "\r\n") {
		return respReply{}, errors.New("malformed RESP header")
	}
	kind := line[0]
	payload := line[1 : len(line)-2]
	switch kind {
	case '+':
		return respReply{str: payload}, nil
	case '-':
		return respReply{}, errors.New("redis: " + payload)
	case ':':
		n, err := strconv.ParseInt(payload, 10, 64)
		if err != nil {
			return respReply{}, err
		}
		return respReply{num: n, str: payload}, nil
	case '$':
		size, err := strconv.Atoi(payload)
		if err != nil {
			return respReply{}, err
		}
		if size < 0 {
			return respReply{isNil: true}, nil
		}
		buf := make([]byte, size+2)
		if _, err := io.ReadFull(r, buf); err != nil {
			return respReply{}, err
		}
		if buf[size] != '\r' || buf[size+1] != '\n' {
			return respReply{}, errors.New("malformed RESP bulk string terminator")
		}
		return respReply{str: string(buf[:size])}, nil
	default:
		return respReply{}, fmt.Errorf("unsupported RESP reply prefix %q", kind)
	}
}

func (c *ResponseCache) roundTrip(ctx context.Context, rc *redisConn, args ...string) (respReply, error) {
	if err := c.applyDeadline(ctx, rc.conn); err != nil {
		return respReply{}, err
	}
	if _, err := rc.conn.Write(encodeRESPCommand(args...)); err != nil {
		return respReply{}, err
	}
	return readRESPReply(rc.r)
}

// exec runs a single Redis command, retrying once with a fresh connection if an idle pooled socket went stale.
func (c *ResponseCache) exec(ctx context.Context, args ...string) (respReply, error) {
	if rc := c.popIdle(); rc != nil {
		reply, err := c.roundTrip(ctx, rc, args...)
		if err == nil {
			c.putIdle(rc)
			return reply, nil
		}
		rc.close()
		// Do not retry if Redis returned an application-level error or caller context ended.
		if strings.HasPrefix(err.Error(), "redis: ") || ctx.Err() != nil {
			return respReply{}, err
		}
	}
	rc, err := c.dial(ctx)
	if err != nil {
		return respReply{}, err
	}
	reply, err := c.roundTrip(ctx, rc, args...)
	if err != nil {
		rc.close()
		return respReply{}, err
	}
	c.putIdle(rc)
	return reply, nil
}

// Ping verifies Redis connectivity.
func (c *ResponseCache) Ping(ctx context.Context) error {
	reply, err := c.exec(ctx, "PING")
	if err != nil {
		return err
	}
	if reply.str != "PONG" {
		return fmt.Errorf("unexpected PING reply %q", reply.str)
	}
	return nil
}

// Get fetches and decodes a cached reply by its full Redis key.
func (c *ResponseCache) Get(ctx context.Context, fullKey string) (*CachedReply, bool, error) {
	reply, err := c.exec(ctx, "GET", fullKey)
	if err != nil {
		return nil, false, err
	}
	if reply.isNil {
		return nil, false, nil
	}
	var entry CachedReply
	if err := json.Unmarshal([]byte(reply.str), &entry); err != nil {
		return nil, false, fmt.Errorf("corrupt cached JSON: %w", err)
	}
	return &entry, true, nil
}

// Set stores a reply in Redis with the configured 3-day TTL (`ttlSeconds`).
func (c *ResponseCache) Set(ctx context.Context, fullKey string, entry CachedReply) error {
	_, err := c.exec(ctx, "SET", fullKey, string(Marshal(entry)), "EX", strconv.Itoa(c.cfg.TTLSeconds))
	return err
}

func (c *ResponseCache) corrKey(correlationID string) string {
	return c.cfg.KeyPrefix + "corr:" + correlationID
}

// BindCorrelation maps a turn's correlation_id to its Redis cache key so a subsequent Downvote can evict it.
// Callers must NOT bind correlation IDs for LeakBlocked entries so attackers cannot evict leak-guard blocks.
func (c *ResponseCache) BindCorrelation(ctx context.Context, correlationID, fullKey string) error {
	if correlationID == "" || fullKey == "" {
		return nil
	}
	_, err := c.exec(ctx, "SET", c.corrKey(correlationID), fullKey, "EX", strconv.Itoa(c.cfg.CorrTTLSeconds))
	return err
}

// InvalidateByCorrelation looks up the cache key linked to correlationID and deletes it unless it is LeakBlocked.
func (c *ResponseCache) InvalidateByCorrelation(ctx context.Context, correlationID string) (string, bool, error) {
	if correlationID == "" {
		return "", false, nil
	}
	ck := c.corrKey(correlationID)
	reply, err := c.exec(ctx, "GET", ck)
	if err != nil || reply.isNil || reply.str == "" {
		return "", false, err
	}
	fullKey := reply.str
	shortHash := ShortCacheKey(c.cfg.KeyPrefix, fullKey)
	if entry, hit, getErr := c.Get(ctx, fullKey); getErr == nil && hit && entry.LeakBlocked {
		_, _ = c.exec(ctx, "DEL", ck)
		return shortHash, false, nil
	}
	delReply, err := c.exec(ctx, "DEL", fullKey, ck)
	if err != nil {
		return shortHash, false, err
	}
	return shortHash, delReply.num > 0, nil
}

// SplitStreamChunks partitions text into UTF-8 word-aligned chunks so strings.Join(chunks, "") == text identically.
func SplitStreamChunks(text string, chunkWords, maxChunkRunes int) []string {
	runes := []rune(text)
	if len(runes) == 0 {
		return nil
	}
	if chunkWords <= 0 {
		chunkWords = 1
	}
	if maxChunkRunes <= 0 {
		maxChunkRunes = 24
	}

	// Partition runes into contiguous spans (each span has at most maxChunkRunes runes and marks whether it ends a word).
	type span struct {
		text   string
		isWord bool
	}
	var spans []span
	for i := 0; i < len(runes); {
		start := i
		if unicode.IsSpace(runes[i]) {
			for i < len(runes) && unicode.IsSpace(runes[i]) && (i-start) < maxChunkRunes {
				i++
			}
			spans = append(spans, span{text: string(runes[start:i]), isWord: false})
			continue
		}
		// Non-space word runes.
		for i < len(runes) && !unicode.IsSpace(runes[i]) && (i-start) < maxChunkRunes {
			i++
		}
		// Attach trailing horizontal spaces (' ' or '\t') while staying within maxChunkRunes.
		for i < len(runes) && (runes[i] == ' ' || runes[i] == '\t') && (i-start) < maxChunkRunes {
			i++
		}
		spans = append(spans, span{text: string(runes[start:i]), isWord: true})
	}

	var chunks []string
	var buf strings.Builder
	wordsInChunk := 0
	runesInChunk := 0

	flush := func() {
		if buf.Len() > 0 {
			chunks = append(chunks, buf.String())
			buf.Reset()
			wordsInChunk = 0
			runesInChunk = 0
		}
	}

	for _, sp := range spans {
		spRunes := len([]rune(sp.text))
		nextWords := wordsInChunk
		if sp.isWord {
			nextWords++
		}
		if buf.Len() > 0 && (nextWords > chunkWords || runesInChunk+spRunes > maxChunkRunes) {
			flush()
		}
		buf.WriteString(sp.text)
		runesInChunk += spRunes
		if sp.isWord {
			wordsInChunk++
		}
		if strings.ContainsRune(sp.text, '\n') && wordsInChunk > 0 {
			flush()
		}
	}
	flush()
	return chunks
}

func sleepWithContext(ctx context.Context, ms int) error {
	if ms <= 0 {
		return ctx.Err()
	}
	timer := time.NewTimer(time.Duration(ms) * time.Millisecond)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-timer.C:
		return nil
	}
}

// StreamCachedReply writes a cached reply as smooth word-paced Ollama NDJSON chunks, flushing after each chunk.
func StreamCachedReply(ctx context.Context, w io.Writer, flush func(), entry CachedReply, cfg CacheStreamConfig) (int, error) {
	if err := sleepWithContext(ctx, cfg.InitialDelayMs); err != nil {
		return 0, err
	}
	chunks := SplitStreamChunks(entry.Content, cfg.ChunkWords, cfg.MaxChunkRunes)
	sent := 0
	for i, piece := range chunks {
		if i > 0 {
			if err := sleepWithContext(ctx, cfg.ChunkDelayMs); err != nil {
				return sent, err
			}
		}
		line := MarshalLine(map[string]any{
			"model": entry.Model,
			"message": map[string]any{
				"role":    "assistant",
				"content": piece,
			},
			"done": false,
		})
		if _, err := io.WriteString(w, line); err != nil {
			return sent, err
		}
		flush()
		sent++
	}
	final := map[string]any{
		"model":       entry.Model,
		"message":     map[string]any{"role": "assistant", "content": ""},
		"done":        true,
		"done_reason": "stop",
	}
	if entry.PromptTokens != nil {
		final["prompt_eval_count"] = *entry.PromptTokens
	}
	if entry.OutputTokens != nil {
		final["eval_count"] = *entry.OutputTokens
	}
	if _, err := io.WriteString(w, MarshalLine(final)); err != nil {
		return sent, err
	}
	flush()
	return sent, nil
}
