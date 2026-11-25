package gateway

import (
	"strings"
	"testing"
)

// ADR-013: the Gateway never lets a model think.

func TestThinkingModelGetsThinkFalseAndIsAskedOnce(t *testing.T) {
	llm := newFakeLLM(t, okStream("Chào bạn")).canThink()
	app := buildApp(t, map[string]any{"featureLevel": map[string]any{"TECHNICIAN": "MVP", "CUSTOMER": "MVP"}}, llm, nil)
	for range 2 {
		if response := app.chat(customerToken, map[string]any{"messages": []any{userMessage("chào")}}, nil); response.Code != 200 {
			t.Fatalf("chat %d", response.Code)
		}
	}
	for i, call := range llm.Calls() {
		if think, sent := call.Body["think"]; !sent || think != false {
			t.Errorf("turn %d: think = %v (sent %v), want false", i+1, think, sent)
		}
	}
	if llm.showCount() != 1 {
		t.Errorf("/api/show asked %d times, want once per model", llm.showCount())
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
