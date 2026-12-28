package gateway

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"sort"
	"strconv"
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

// PostChat POSTs a vLLM / OpenAI-compatible /v1/chat/completions request. It fails if response headers do not arrive
// within firstByteTimeout. Once streaming has started there is no Gateway deadline; the client aborts through ctx.
// The caller closes the body and calls done when the stream is over.
func PostChat(ctx context.Context, client *http.Client, target LlmTarget, body []byte, firstByteTimeout time.Duration) (*http.Response, func(), error) {
	ctx, cancel := context.WithCancel(ctx)
	var timedOut atomic.Bool
	timer := time.AfterFunc(firstByteTimeout, func() { timedOut.Store(true); cancel() })
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, target.BaseURL+"/v1/chat/completions", bytes.NewReader(body))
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

// ToOpenAIMessages translates client messages (Ollama/LangChain format) into OpenAI/vLLM messages, ensuring
// assistant tool_calls carry stringified arguments + IDs and subsequent tool messages carry matching tool_call_id.
func ToOpenAIMessages(system string, msgs []clientMessage) []map[string]any {
	out := make([]map[string]any, 0, len(msgs)+1)
	out = append(out, map[string]any{"role": "system", "content": system})
	var pendingIDs []string
	nextCallID := 1
	for _, msg := range msgs {
		switch msg.Role {
		case "assistant":
			entry := map[string]any{"role": "assistant", "content": msg.Content}
			if len(msg.ToolCalls) > 0 && string(msg.ToolCalls) != "null" {
				var rawCalls []struct {
					ID       string `json:"id"`
					Type     string `json:"type"`
					Function struct {
						Name      string          `json:"name"`
						Arguments json.RawMessage `json:"arguments"`
					} `json:"function"`
				}
				if json.Unmarshal(msg.ToolCalls, &rawCalls) == nil && len(rawCalls) > 0 {
					pendingIDs = pendingIDs[:0]
					formatted := make([]map[string]any, 0, len(rawCalls))
					for _, tc := range rawCalls {
						id := tc.ID
						if id == "" {
							id = "call_" + strconv.Itoa(nextCallID)
							nextCallID++
						}
						pendingIDs = append(pendingIDs, id)
						argsStr := "{}"
						if len(tc.Function.Arguments) > 0 {
							var asString string
							if json.Unmarshal(tc.Function.Arguments, &asString) == nil {
								argsStr = asString
							} else {
								argsStr = string(tc.Function.Arguments)
							}
						}
						formatted = append(formatted, map[string]any{
							"id":   id,
							"type": "function",
							"function": map[string]any{
								"name":      tc.Function.Name,
								"arguments": argsStr,
							},
						})
					}
					entry["tool_calls"] = formatted
				}
			}
			out = append(out, entry)
		case "tool":
			callID := "call_" + strconv.Itoa(nextCallID)
			if len(pendingIDs) > 0 {
				callID = pendingIDs[0]
				pendingIDs = pendingIDs[1:]
			} else {
				nextCallID++
			}
			entry := map[string]any{"role": "tool", "tool_call_id": callID, "content": msg.Content}
			if msg.ToolName != "" {
				entry["name"] = msg.ToolName
			}
			out = append(out, entry)
		default:
			out = append(out, map[string]any{"role": msg.Role, "content": msg.Content})
		}
	}
	return out
}

// OpenAIToOllamaStream translates a vLLM/OpenAI SSE stream into Ollama NDJSON lines so LeakGuard, SummarizeStream,
// and the frontend ChatOllama client work without changes. Any reasoning/thinking deltas are dropped.
func OpenAIToOllamaStream(model string, src io.ReadCloser) io.ReadCloser {
	pr, pw := io.Pipe()
	go func() {
		defer src.Close()
		defer pw.Close()

		type accTool struct {
			id   string
			name string
			args strings.Builder
		}
		toolCalls := map[int]*accTool{}
		var promptTokens, outputTokens *int
		doneReason := "stop"

		writeLine := func(payload map[string]any) {
			line := append(Marshal(payload), '\n')
			_, _ = pw.Write(line)
		}

		flushTools := func() {
			if len(toolCalls) == 0 {
				return
			}
			indices := make([]int, 0, len(toolCalls))
			for idx := range toolCalls {
				indices = append(indices, idx)
			}
			sort.Ints(indices)
			list := make([]map[string]any, 0, len(indices))
			for _, idx := range indices {
				tc := toolCalls[idx]
				rawArgs := strings.TrimSpace(tc.args.String())
				var argsObj any = map[string]any{}
				if rawArgs != "" {
					var parsed any
					if json.Unmarshal([]byte(rawArgs), &parsed) == nil && parsed != nil {
						argsObj = parsed
					}
				}
				entry := map[string]any{
					"function": map[string]any{
						"name":      tc.name,
						"arguments": argsObj,
					},
				}
				if tc.id != "" {
					entry["id"] = tc.id
				}
				list = append(list, entry)
			}
			toolCalls = map[int]*accTool{}
			writeLine(map[string]any{
				"model": model,
				"message": map[string]any{
					"role":       "assistant",
					"content":    "",
					"tool_calls": list,
				},
				"done": false,
			})
		}

		scanner := bufio.NewScanner(src)
		scanner.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
		for scanner.Scan() {
			line := strings.TrimSpace(scanner.Text())
			if line == "" || strings.HasPrefix(line, ":") {
				continue
			}
			if !strings.HasPrefix(line, "data:") {
				continue
			}
			data := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
			if data == "[DONE]" {
				break
			}
			var chunk struct {
				Model   string `json:"model"`
				Choices []struct {
					Delta struct {
						Content   string `json:"content"`
						ToolCalls []struct {
							Index    int    `json:"index"`
							ID       string `json:"id"`
							Function struct {
								Name      string `json:"name"`
								Arguments string `json:"arguments"`
							} `json:"function"`
						} `json:"tool_calls"`
					} `json:"delta"`
					FinishReason *string `json:"finish_reason"`
				} `json:"choices"`
				Usage *struct {
					PromptTokens     int `json:"prompt_tokens"`
					CompletionTokens int `json:"completion_tokens"`
				} `json:"usage"`
				Error *struct {
					Message string `json:"message"`
				} `json:"error"`
			}
			if json.Unmarshal([]byte(data), &chunk) != nil {
				continue
			}
			if chunk.Error != nil && chunk.Error.Message != "" {
				writeLine(map[string]any{"error": chunk.Error.Message, "done": true})
				return
			}
			if chunk.Model != "" {
				model = chunk.Model
			}
			if chunk.Usage != nil {
				pt, ct := chunk.Usage.PromptTokens, chunk.Usage.CompletionTokens
				promptTokens, outputTokens = &pt, &ct
			}
			for _, choice := range chunk.Choices {
				if choice.Delta.Content != "" {
					writeLine(map[string]any{
						"model": model,
						"message": map[string]any{
							"role":    "assistant",
							"content": choice.Delta.Content,
						},
						"done": false,
					})
				}
				for _, tc := range choice.Delta.ToolCalls {
					acc, ok := toolCalls[tc.Index]
					if !ok {
						acc = &accTool{}
						toolCalls[tc.Index] = acc
					}
					if tc.ID != "" {
						acc.id = tc.ID
					}
					if tc.Function.Name != "" {
						acc.name += tc.Function.Name
					}
					if tc.Function.Arguments != "" {
						acc.args.WriteString(tc.Function.Arguments)
					}
				}
				if choice.FinishReason != nil && *choice.FinishReason != "" {
					if *choice.FinishReason == "tool_calls" {
						doneReason = "stop"
					} else {
						doneReason = *choice.FinishReason
					}
					flushTools()
				}
			}
		}

		flushTools()
		final := map[string]any{
			"model":       model,
			"message":     map[string]any{"role": "assistant", "content": ""},
			"done":        true,
			"done_reason": doneReason,
		}
		if promptTokens != nil {
			final["prompt_eval_count"] = *promptTokens
		}
		if outputTokens != nil {
			final["eval_count"] = *outputTokens
		}
		writeLine(final)
	}()
	return pr
}

var (
	warmingMu sync.Mutex
	warmingUp = map[string]bool{}
)

// WarmUpRoles pre-warms vLLM prefix cache by sending the system prompt and tools for each configured role
// (max_tokens=1, stream=false, enable_thinking=false) and logs each attempt as `llm_warmup`.
func WarmUpRoles(client *http.Client, target LlmTarget, prompts *PromptBuilder, tools []ContractTool,
	roles []UserRole, levels map[UserRole]FeatureLevel, timeout time.Duration, logger *StdoutLogger) {
	if len(roles) == 0 {
		return
	}
	key := target.BaseURL + "\x00" + target.Model
	warmingMu.Lock()
	if warmingUp[key] {
		warmingMu.Unlock()
		return
	}
	warmingUp[key] = true
	warmingMu.Unlock()

	go func() {
		defer func() {
			warmingMu.Lock()
			delete(warmingUp, key)
			warmingMu.Unlock()
		}()
		for _, role := range roles {
			level := levels[role]
			if level == LevelOff || level == "" {
				continue
			}
			started := time.Now()
			system, err := prompts.Build(role, level, nil)
			if err != nil {
				logger.Emit("warn", "llm_warmup", map[string]any{
					"role": role, "model": target.Model, "base_url": target.BaseURL,
					"latency_ms": time.Since(started).Milliseconds(), "ok": false, "error": err.Error(),
				})
				continue
			}
			var roleTools []OllamaTool
			for _, tool := range ToolsFor(tools, role, level) {
				roleTools = append(roleTools, ToOllamaTool(tool))
			}
			payload := map[string]any{
				"model":                target.Model,
				"messages":             []map[string]any{{"role": "system", "content": system}, {"role": "user", "content": "ping"}},
				"max_tokens":           1,
				"stream":               false,
				"chat_template_kwargs": map[string]any{"enable_thinking": false},
			}
			if len(roleTools) > 0 {
				payload["tools"] = roleTools
			}
			ctx, cancel := context.WithTimeout(context.Background(), timeout)
			req, reqErr := http.NewRequestWithContext(ctx, http.MethodPost, target.BaseURL+"/v1/chat/completions", bytes.NewReader(Marshal(payload)))
			if reqErr != nil {
				cancel()
				logger.Emit("warn", "llm_warmup", map[string]any{
					"role": role, "model": target.Model, "base_url": target.BaseURL,
					"latency_ms": time.Since(started).Milliseconds(), "ok": false, "error": reqErr.Error(),
				})
				continue
			}
			setAuth(req, target.APIKey)
			resp, doErr := client.Do(req)
			cancel()
			if doErr != nil {
				logger.Emit("warn", "llm_warmup", map[string]any{
					"role": role, "model": target.Model, "base_url": target.BaseURL,
					"latency_ms": time.Since(started).Milliseconds(), "ok": false, "error": doErr.Error(),
				})
				continue
			}
			_, _ = io.Copy(io.Discard, resp.Body)
			resp.Body.Close()
			if resp.StatusCode < 200 || resp.StatusCode >= 300 {
				logger.Emit("warn", "llm_warmup", map[string]any{
					"role": role, "model": target.Model, "base_url": target.BaseURL,
					"latency_ms": time.Since(started).Milliseconds(), "ok": false,
					"error": fmt.Sprintf("/v1/chat/completions responded %d", resp.StatusCode),
				})
				continue
			}
			logger.Emit("info", "llm_warmup", map[string]any{
				"role": role, "model": target.Model, "base_url": target.BaseURL,
				"latency_ms": time.Since(started).Milliseconds(), "ok": true,
			})
		}
	}()
}

// Embed calls /api/embed: one vector per input.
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

// ChatSummary is the final assistant message rebuilt from the NDJSON stream, for logging.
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

// SummarizeStream rebuilds the final assistant message from an NDJSON stream.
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
