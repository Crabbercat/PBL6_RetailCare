package gateway

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// UpstreamError is a model that failed or did not answer in time.
type UpstreamError struct {
	Message string
	Status  int
}

func (e *UpstreamError) Error() string { return e.Message }

func setAuth(request *http.Request, apiKey string) {
	request.Header.Set("Content-Type", "application/json")
	if apiKey != "" {
		request.Header.Set("Authorization", "Bearer "+apiKey)
	}
}

// PostChat POSTs an Ollama /api/chat request. It fails if the response headers (≈ first token, Ollama flushes headers
// with the first chunk) do not arrive within firstByteTimeout. Once streaming has started there is no Gateway
// deadline; the client aborts through ctx. The caller closes the body and calls done when the stream is over.
func PostChat(ctx context.Context, client *http.Client, target LlmTarget, body []byte, firstByteTimeout time.Duration) (*http.Response, func(), error) {
	ctx, cancel := context.WithCancel(ctx)
	var timedOut atomic.Bool
	timer := time.AfterFunc(firstByteTimeout, func() { timedOut.Store(true); cancel() })
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, target.BaseURL+"/api/chat", bytes.NewReader(body))
	if err != nil {
		timer.Stop()
		cancel()
		return nil, nil, &UpstreamError{Message: "LLM unreachable: " + err.Error()}
	}
	setAuth(request, target.APIKey)
	response, err := client.Do(request)
	stopped := timer.Stop()
	if err != nil || (!stopped && timedOut.Load()) {
		if response != nil {
			response.Body.Close()
		}
		cancel()
		if timedOut.Load() {
			return nil, nil, &UpstreamError{Message: "LLM first byte timeout"}
		}
		return nil, nil, &UpstreamError{Message: "LLM unreachable: " + err.Error()}
	}
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		response.Body.Close()
		cancel()
		return nil, nil, &UpstreamError{Message: fmt.Sprintf("LLM responded %d", response.StatusCode), Status: response.StatusCode}
	}
	return response, cancel, nil
}

var (
	warmingMu sync.Mutex
	warmingUp = map[string]bool{}
)

// WarmUp fires a warm-up when the chat opens: an /api/chat with no messages makes Ollama load the model (and wakes a
// scaled-to-zero Modal container). numCtx must match chat requests, otherwise Ollama reloads the model on the first
// turn. One warm-up per target at a time; timeout must cover a Modal cold start, since aborting earlier makes Ollama
// abort the load.
func WarmUp(client *http.Client, target LlmTarget, keepAlive string, numCtx int, timeout time.Duration) {
	warmingMu.Lock()
	if warmingUp[target.BaseURL] {
		warmingMu.Unlock()
		return
	}
	warmingUp[target.BaseURL] = true
	warmingMu.Unlock()
	body := Marshal(map[string]any{"model": target.Model, "messages": []any{}, "keep_alive": keepAlive, "options": map[string]any{"num_ctx": numCtx}})
	go func() {
		defer func() {
			warmingMu.Lock()
			delete(warmingUp, target.BaseURL)
			warmingMu.Unlock()
		}()
		ctx, cancel := context.WithTimeout(context.Background(), timeout)
		defer cancel()
		request, err := http.NewRequestWithContext(ctx, http.MethodPost, target.BaseURL+"/api/chat", bytes.NewReader(body))
		if err != nil {
			return
		}
		setAuth(request, target.APIKey)
		if response, err := client.Do(request); err == nil {
			_, _ = io.Copy(io.Discard, response.Body)
			response.Body.Close()
		}
	}()
}

// Thinking decides the `think` field per model (ADR-013, selective thinking): a model with the `thinking` capability
// (Ollama /api/show) thinks only on the first call of a turn, where it must classify the question and pick tools, and
// not on the calls that answer from tool results. A model without the capability gets no `think` field, since some
// reject it. Each model is asked once; a failed lookup is not remembered (asked again next time) and sends
// `think: false`.
type Thinking struct {
	client  *http.Client
	timeout time.Duration
	mu      sync.Mutex
	known   map[string]bool
}

// NewThinking creates the lookup; timeout bounds each /api/show call.
func NewThinking(client *http.Client, timeout time.Duration) *Thinking {
	return &Thinking{client: client, timeout: timeout, known: map[string]bool{}}
}

var (
	thinkOff = false
	thinkOn  = true
)

// Flag is the `think` value to send to target: true on the first call of a turn (plan), false otherwise, or nil to
// leave the field out for a model that cannot think.
func (t *Thinking) Flag(ctx context.Context, target LlmTarget, plan bool) *bool {
	key := target.BaseURL + "\x00" + target.Model
	t.mu.Lock()
	supports, found := t.known[key]
	t.mu.Unlock()
	if !found {
		capabilities, err := modelCapabilities(ctx, t.client, target, t.timeout)
		if err != nil {
			return &thinkOff
		}
		supports = slices.Contains(capabilities, "thinking")
		t.mu.Lock()
		t.known[key] = supports
		t.mu.Unlock()
	}
	if !supports {
		return nil
	}
	if plan {
		return &thinkOn
	}
	return &thinkOff
}

func modelCapabilities(ctx context.Context, client *http.Client, target LlmTarget, timeout time.Duration) ([]string, error) {
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, target.BaseURL+"/api/show", bytes.NewReader(Marshal(map[string]any{"model": target.Model})))
	if err != nil {
		return nil, err
	}
	setAuth(request, target.APIKey)
	response, err := client.Do(request)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return nil, fmt.Errorf("/api/show responded %d", response.StatusCode)
	}
	var body struct {
		Capabilities []string `json:"capabilities"`
	}
	if err := json.NewDecoder(response.Body).Decode(&body); err != nil {
		return nil, err
	}
	return body.Capabilities, nil
}

// Embed calls Ollama /api/embed: one vector per input.
func Embed(ctx context.Context, client *http.Client, target EmbedTarget, inputs []string) ([][]float64, error) {
	ctx, cancel := context.WithTimeout(ctx, time.Duration(target.TimeoutMs)*time.Millisecond)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, target.BaseURL+"/api/embed",
		bytes.NewReader(Marshal(map[string]any{"model": target.Model, "input": inputs})))
	if err != nil {
		return nil, err
	}
	setAuth(request, target.APIKey)
	response, err := client.Do(request)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return nil, &UpstreamError{Message: fmt.Sprintf("embedding responded %d", response.StatusCode), Status: response.StatusCode}
	}
	var body struct {
		Embeddings [][]float64 `json:"embeddings"`
	}
	if err := json.NewDecoder(response.Body).Decode(&body); err != nil || len(body.Embeddings) != len(inputs) {
		return nil, &UpstreamError{Message: "bad embedding response"}
	}
	return body.Embeddings, nil
}

// ChatSummary is the final assistant message rebuilt from an Ollama NDJSON stream, for logging; the timings come from
// Ollama's last line (nanoseconds there, milliseconds here).
type ChatSummary struct {
	Content       string
	ToolCalls     []json.RawMessage
	PromptTokens  *int
	OutputTokens  *int
	DoneReason    string
	LoadMs        *int64
	PromptEvalMs  *int64
	EvalMs        *int64
	ThinkingChars int
	Error         string
}

// SummarizeStream rebuilds the final assistant message from an Ollama NDJSON stream.
func SummarizeStream(text string) ChatSummary {
	summary := ChatSummary{ToolCalls: []json.RawMessage{}}
	for _, line := range strings.Split(text, "\n") {
		if strings.TrimSpace(line) == "" {
			continue
		}
		var chunk struct {
			Message *struct {
				Content   string            `json:"content"`
				Thinking  string            `json:"thinking"`
				ToolCalls []json.RawMessage `json:"tool_calls"`
			} `json:"message"`
			PromptEvalCount    *int   `json:"prompt_eval_count"`
			EvalCount          *int   `json:"eval_count"`
			DoneReason         string `json:"done_reason"`
			LoadDuration       *int64 `json:"load_duration"`
			PromptEvalDuration *int64 `json:"prompt_eval_duration"`
			EvalDuration       *int64 `json:"eval_duration"`
			Error              string `json:"error"`
		}
		if err := json.Unmarshal([]byte(line), &chunk); err != nil {
			summary.Error = "unparseable chunk"
			continue
		}
		if chunk.Message != nil {
			summary.Content += chunk.Message.Content
			summary.ThinkingChars += textLength(chunk.Message.Thinking)
			summary.ToolCalls = append(summary.ToolCalls, chunk.Message.ToolCalls...)
		}
		if chunk.DoneReason != "" {
			summary.DoneReason = chunk.DoneReason
		}
		for _, timing := range []struct {
			from *int64
			to   **int64
		}{{chunk.LoadDuration, &summary.LoadMs}, {chunk.PromptEvalDuration, &summary.PromptEvalMs}, {chunk.EvalDuration, &summary.EvalMs}} {
			if timing.from != nil {
				ms := *timing.from / 1_000_000
				*timing.to = &ms
			}
		}
		if chunk.PromptEvalCount != nil {
			summary.PromptTokens = chunk.PromptEvalCount
		}
		if chunk.EvalCount != nil {
			summary.OutputTokens = chunk.EvalCount
		}
		if chunk.Error != "" {
			summary.Error = chunk.Error
		}
	}
	return summary
}

func isUpstream(err error) bool {
	var upstream *UpstreamError
	return errors.As(err, &upstream)
}
