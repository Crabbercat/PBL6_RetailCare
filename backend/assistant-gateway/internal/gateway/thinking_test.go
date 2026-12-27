package gateway

import (
	"net/http"
	"strings"
	"testing"
)

// ADR-013: the Gateway never lets a model think.

func TestThinkingModelThinksOnlyOnTheFirstCallOfATurnAndIsAskedOnce(t *testing.T) {
	llm := newFakeLLM(t, okStream("Chào bạn")).canThink()
	app := buildApp(t, map[string]any{"featureLevel": map[string]any{"TECHNICIAN": "MVP", "CUSTOMER": "MVP"}}, llm, nil)
	first := map[string]any{"messages": []any{userMessage("phiếu 7006?")}}
	afterTool := map[string]any{"messages": []any{userMessage("phiếu 7006?"),
		map[string]any{"role": "assistant", "content": "", "tool_calls": []any{map[string]any{"function": map[string]any{"name": "get_repair_record", "arguments": map[string]any{"repair_id": 7006}}}}},
		map[string]any{"role": "tool", "tool_name": "get_repair_record", "content": "<tool_data>{}</tool_data>"}}}
	for _, body := range []map[string]any{first, afterTool} {
		if response := app.chat(customerToken, body, nil); response.Code != 200 {
			t.Fatalf("chat %d", response.Code)
		}
	}
	calls := llm.Calls()
	if think := calls[0].Body["think"]; think != true {
		t.Errorf("first call of a turn: think = %v, want true", think)
	}
	if think, sent := calls[1].Body["think"]; !sent || think != false {
		t.Errorf("call after a tool result: think = %v (sent %v), want false", think, sent)
	}
	if llm.showCount() != 1 {
		t.Errorf("/api/show asked %d times, want once per model", llm.showCount())
	}
}

func TestThinkingNeverReachesTheClientButIsCounted(t *testing.T) {
	llm := newFakeLLM(t, func(_ llmCall, w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(ndjson(
			map[string]any{"message": map[string]any{"role": "assistant", "content": "", "thinking": "Quy tắc an toàn: không bao giờ in"}, "done": false},
			map[string]any{"message": map[string]any{"role": "assistant", "content": "Chào bạn"}, "done": false},
			map[string]any{"message": map[string]any{"role": "assistant", "content": ""}, "done": true, "done_reason": "stop"},
		)))
	})
	llm.canThink()
	app := buildApp(t, map[string]any{"featureLevel": map[string]any{"TECHNICIAN": "MVP", "CUSTOMER": "MVP"}}, llm, nil)
	response := app.chat(customerToken, map[string]any{"messages": []any{userMessage("chào")}}, nil)
	body := response.Body.String()
	if strings.Contains(body, "thinking") || strings.Contains(body, "Quy tắc an toàn") || !strings.Contains(body, "Chào bạn") {
		t.Errorf("client got %q", body)
	}
	if lines := strings.Count(strings.TrimSpace(body), "\n") + 1; lines != 2 {
		t.Errorf("a thinking-only line should be dropped: %d lines", lines)
	}
	ops := readLog(t, app.dataDir, "ops")
	if ops[len(ops)-1]["thinking_chars"] != float64(len([]rune("Quy tắc an toàn: không bao giờ in"))) {
		t.Errorf("ops %v", ops[len(ops)-1])
	}
}

func TestModelWithoutThinkingGetsNoThinkField(t *testing.T) {
	llm := newFakeLLM(t, okStream("Chào bạn"))
	app := buildApp(t, map[string]any{"featureLevel": map[string]any{"TECHNICIAN": "MVP", "CUSTOMER": "MVP"}}, llm, nil)
	app.chat(customerToken, map[string]any{"messages": []any{userMessage("chào")}}, nil)
	if _, sent := llm.Calls()[0].Body["think"]; sent {
		t.Errorf("think sent to a model without the thinking capability: %v", llm.Calls()[0].Body)
	}
}

func TestThinkIsNoLongerASetting(t *testing.T) {
	file := fileConfig(t)
	file["think"] = false
	if _, err := load(t, secrets, file); err == nil || !strings.Contains(err.Error(), `khóa lạ "think"`) {
		t.Errorf("think still accepted: %v", err)
	}
}
