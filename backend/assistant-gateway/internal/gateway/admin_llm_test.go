package gateway

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func parseStdoutLines(t *testing.T, raw string) []map[string]any {
	t.Helper()
	var out []map[string]any
	for _, line := range strings.Split(strings.TrimSpace(raw), "\n") {
		if strings.TrimSpace(line) == "" {
			continue
		}
		var rec map[string]any
		if err := json.Unmarshal([]byte(line), &rec); err != nil {
			t.Fatalf("stdout line is not valid JSON: %v\nline: %s", err, line)
		}
		out = append(out, rec)
	}
	return out
}

func adminToken() string {
	return signToken(map[string]any{
		"sub": 1, "role_id": 1, "type": "access", "exp": float64(time.Now().Add(time.Hour).Unix()),
	}, testSecret, "HS256")
}

func staffToken() string {
	return signToken(map[string]any{
		"sub": 3, "role_id": 3, "type": "access", "exp": float64(time.Now().Add(time.Hour).Unix()),
	}, testSecret, "HS256")
}

func TestAdminLlmTargetAuthAndGet(t *testing.T) {
	app := buildApp(t, nil, nil, nil)

	// Missing token -> 401 + auth_failed stdout log
	res := app.do(http.MethodGet, "/api/assistant/v1/admin/llm-target", "", nil, nil)
	if res.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", res.Code)
	}

	// Non-admin (STAFF role_id=3) -> 403 + role_denied stdout log
	res = app.do(http.MethodGet, "/api/assistant/v1/admin/llm-target", staffToken(), nil, nil)
	if res.Code != http.StatusForbidden {
		t.Fatalf("expected 403, got %d: %s", res.Code, res.Body.String())
	}

	// Admin (role_id=1) -> 200 without api_key
	res = app.do(http.MethodGet, "/api/assistant/v1/admin/llm-target", adminToken(), nil, nil)
	if res.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", res.Code, res.Body.String())
	}
	var body map[string]any
	if err := json.Unmarshal(res.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body["model"] != "qwen3:4b-instruct" || body["has_api_key"] != true {
		t.Fatalf("unexpected body: %v", body)
	}
	if _, leaked := body["api_key"]; leaked {
		t.Fatalf("api_key must never be returned: %v", body)
	}

	lines := parseStdoutLines(t, app.stdout.String())
	if len(lines) != 2 || lines[0]["event"] != "auth_failed" || lines[1]["event"] != "role_denied" {
		t.Fatalf("unexpected stdout logs: %v", lines)
	}
	if lines[0]["service"] != "assistant-gateway" {
		t.Fatalf("expected service=assistant-gateway, got %v", lines[0])
	}
}

func TestAdminLlmTargetCheckAndUpdate(t *testing.T) {
	var seenAuth string
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/models" {
			http.NotFound(w, r)
			return
		}
		seenAuth = r.Header.Get("Authorization")
		if seenAuth == "Bearer wrong-key" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"data":[{"id":"qwen3:8b"},{"id":"llama3"}]}`))
	}))
	defer upstream.Close()

	app := buildApp(t, nil, nil, nil)

	// Invalid URL -> 422
	res := app.do(http.MethodPost, "/api/assistant/v1/admin/llm-target/check", adminToken(), map[string]any{
		"base_url": "ftp://bad", "model": "qwen3:8b",
	}, nil)
	if res.Code != http.StatusUnprocessableEntity {
		t.Fatalf("expected 422, got %d", res.Code)
	}

	// Wrong key -> 502 LLM_CHECK_FAILED
	res = app.do(http.MethodPost, "/api/assistant/v1/admin/llm-target/check", adminToken(), map[string]any{
		"base_url": upstream.URL, "model": "qwen3:8b", "api_key": "wrong-key",
	}, nil)
	if res.Code != http.StatusBadGateway {
		t.Fatalf("expected 502, got %d: %s", res.Code, res.Body.String())
	}

	// Missing model on PUT -> 502 and config file unchanged
	res = app.do(http.MethodPut, "/api/assistant/v1/admin/llm-target", adminToken(), map[string]any{
		"base_url": upstream.URL, "model": "nonexistent",
	}, nil)
	if res.Code != http.StatusBadGateway {
		t.Fatalf("expected 502, got %d", res.Code)
	}
	if app.llm.Current().Model != "qwen3:4b-instruct" {
		t.Fatalf("failed PUT must not overwrite current model, got %s", app.llm.Current().Model)
	}

	// Valid PUT with empty api_key preserves existing key ("llm-key") and strips trailing /v1
	res = app.do(http.MethodPut, "/api/assistant/v1/admin/llm-target", adminToken(), map[string]any{
		"base_url": upstream.URL + "/v1/", "model": "qwen3:8b", "api_key": "",
	}, nil)
	if res.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", res.Code, res.Body.String())
	}
	if seenAuth != "Bearer llm-key" {
		t.Fatalf("expected existing key to be preserved, got Authorization=%q", seenAuth)
	}
	if got := app.llm.Current(); got.Model != "qwen3:8b" || got.BaseURL != upstream.URL || got.APIKey != "llm-key" {
		t.Fatalf("unexpected updated target: %+v", got)
	}

	// Clear API key explicitly
	res = app.do(http.MethodPut, "/api/assistant/v1/admin/llm-target", adminToken(), map[string]any{
		"base_url": upstream.URL, "model": "llama3", "clear_api_key": true,
	}, nil)
	if res.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", res.Code, res.Body.String())
	}
	if seenAuth != "" {
		t.Fatalf("expected empty Authorization after clear_api_key, got %q", seenAuth)
	}
	if got := app.llm.Current(); got.Model != "llama3" || got.APIKey != "" {
		t.Fatalf("expected cleared key and model llama3, got %+v", got)
	}

	// File permissions must stay 0600 and stdout must never contain raw API keys
	info, err := os.Stat(app.llmFile)
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode().Perm() != 0o600 {
		t.Fatalf("expected 0600 mode on llm-api config file, got %o", info.Mode().Perm())
	}
	rawStdout := app.stdout.String()
	if strings.Contains(rawStdout, "llm-key") || strings.Contains(rawStdout, "wrong-key") {
		t.Fatalf("API key leaked into stdout logs: %s", rawStdout)
	}
	lines := parseStdoutLines(t, rawStdout)
	var sawCheckFail, sawUpdateOK bool
	for _, line := range lines {
		if line["event"] == "admin_llm_check" && line["ok"] == false {
			sawCheckFail = true
		}
		if line["event"] == "admin_llm_update" && line["ok"] == true && line["new_model"] == "llama3" {
			sawUpdateOK = true
		}
	}
	if !sawCheckFail || !sawUpdateOK {
		t.Fatalf("expected admin_llm_check(false) and admin_llm_update(true), got %v", lines)
	}
}

func TestStdoutLogsLlmCallAndEventsWithoutContent(t *testing.T) {
	llm := newFakeLLM(t, okStream("Xin chào khách hàng bí mật 0901234567"))
	defer llm.Close()

	app := buildApp(t, nil, llm, nil)
	res := app.chat(adminToken(), map[string]any{
		"messages": []map[string]any{{"role": "user", "content": "Số điện thoại của tôi là 0901234567"}},
	}, nil)
	if res.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", res.Code, res.Body.String())
	}

	res = app.do(http.MethodPost, "/api/assistant/v1/events", adminToken(), map[string]any{
		"type": "rating", "correlation_id": "turn-1", "value": "up",
	}, nil)
	if res.Code != http.StatusAccepted {
		t.Fatalf("expected 202, got %d", res.Code)
	}

	raw := app.stdout.String()
	if strings.Contains(raw, "0901234567") || strings.Contains(raw, "bí mật") {
		t.Fatalf("chat content/PII must not be printed to stdout: %s", raw)
	}
	lines := parseStdoutLines(t, raw)
	var sawLlmCall, sawEvent bool
	for _, line := range lines {
		if line["event"] == "llm_call" && line["model"] == "qwen3:4b-instruct" {
			sawLlmCall = true
		}
		if line["event"] == "client_event" && line["type"] == "rating" {
			sawEvent = true
		}
	}
	if !sawLlmCall || !sawEvent {
		t.Fatalf("expected llm_call and client_event in stdout, got %v", lines)
	}
}

func TestStdoutEmitsLlmCallWarnAfterSlowLlmCall(t *testing.T) {
	llm := newFakeLLM(t, okStream("Phản hồi chậm"))
	defer llm.Close()

	// Set threshold to 10ms and sleep 25ms in fake LLM so latencyMs > slowLlmWarnMs
	slowLLM := newFakeLLM(t, func(_ llmCall, w http.ResponseWriter, _ *http.Request) {
		time.Sleep(25 * time.Millisecond)
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = w.Write([]byte(okSSE("Phản hồi chậm")))
	})
	defer slowLLM.Close()

	app := buildApp(t, map[string]any{"slowLlmWarnMs": 10}, slowLLM, nil)
	res := app.chat(adminToken(), map[string]any{
		"messages": []map[string]any{{"role": "user", "content": "Xin chào"}},
	}, nil)
	if res.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", res.Code, res.Body.String())
	}

	lines := parseStdoutLines(t, app.stdout.String())
	callIdx, warnIdx := -1, -1
	for i, line := range lines {
		if line["event"] == "llm_call" {
			callIdx = i
		}
		if line["event"] == "llm_call_warn" {
			warnIdx = i
			if line["level"] != "warn" || line["content"] != "Slow response detected" {
				t.Fatalf("unexpected llm_call_warn fields: %v", line)
			}
		}
	}
	if callIdx < 0 || warnIdx != callIdx+1 {
		t.Fatalf("expected llm_call_warn immediately after llm_call, got callIdx=%d warnIdx=%d lines=%v", callIdx, warnIdx, lines)
	}
}

func TestOpenAIToOllamaStreamTranslatesToolCallsAndDropsReasoning(t *testing.T) {
	sse := strings.Join([]string{
		`data: {"model":"qwen3-vllm","choices":[{"delta":{"reasoning_content":"secret chain of thought"},"finish_reason":null}]}`,
		`data: {"model":"qwen3-vllm","choices":[{"delta":{"content":"Xin chào "},"finish_reason":null}]}`,
		`data: {"model":"qwen3-vllm","choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","function":{"name":"list_my_","arguments":"{\"status\":"}}]},"finish_reason":null}]}`,
		`data: {"model":"qwen3-vllm","choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"repairs","arguments":"\"OPEN\"}"}}]},"finish_reason":"tool_calls"}]}`,
		`data: {"model":"qwen3-vllm","choices":[],"usage":{"prompt_tokens":120,"completion_tokens":15}}`,
		`data: [DONE]`,
	}, "\n\n") + "\n\n"

	llm := newFakeLLM(t, func(_ llmCall, w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = w.Write([]byte(sse))
	})
	app := buildApp(t, nil, llm, nil)
	res := app.chat(adminToken(), map[string]any{
		"messages": []map[string]any{{"role": "user", "content": "Xem đơn của tôi"}},
	}, nil)
	if res.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", res.Code, res.Body.String())
	}
	if strings.Contains(res.Body.String(), "secret chain of thought") {
		t.Fatalf("reasoning_content must be dropped, got: %s", res.Body.String())
	}
	summary := SummarizeStream(res.Body.String())
	if summary.Content != "Xin chào " {
		t.Fatalf("unexpected content: %q", summary.Content)
	}
	if len(summary.ToolCalls) != 1 || !strings.Contains(string(summary.ToolCalls[0]), `"list_my_repairs"`) || !strings.Contains(string(summary.ToolCalls[0]), `"OPEN"`) {
		t.Fatalf("unexpected tool calls: %v", summary.ToolCalls)
	}
	if summary.PromptTokens == nil || *summary.PromptTokens != 120 || summary.OutputTokens == nil || *summary.OutputTokens != 15 {
		t.Fatalf("unexpected usage: prompt=%v output=%v", summary.PromptTokens, summary.OutputTokens)
	}
}

func TestWarmUpRolesLogsLlmWarmup(t *testing.T) {
	llm := newFakeLLM(t, func(_ llmCall, w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"choices":[{"message":{"role":"assistant","content":"ok"}}]}`))
	})
	app := buildApp(t, nil, llm, nil)
	app.do(http.MethodGet, base+"/config", adminToken(), nil, nil)
	waitFor(t, func() bool {
		return strings.Contains(app.stdout.String(), `"event":"llm_warmup"`)
	})
	lines := parseStdoutLines(t, app.stdout.String())
	var sawWarmup bool
	for _, line := range lines {
		if line["event"] == "llm_warmup" && line["ok"] == true {
			sawWarmup = true
		}
	}
	if !sawWarmup {
		t.Fatalf("expected llm_warmup(ok=true) in stdout, got %v", lines)
	}
}
