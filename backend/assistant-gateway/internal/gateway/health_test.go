package gateway

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
)

var healthOptions = HealthOptions{IntervalMs: 1000, TimeoutMs: 100, ActiveWindowMs: 10_000, RetryAfterMs: 5000}

func TestHealthChecksOnlyWhileTheAssistantIsInUse(t *testing.T) {
	var clock int64
	llm := newFakeLLM(t, func(_ llmCall, w http.ResponseWriter, _ *http.Request) { _, _ = io.WriteString(w, `{"data":[]}`) })
	health := NewLlmHealth(func() LlmTarget { return LlmTarget{BaseURL: llm.URL, Model: "qwen3:8b", APIKey: "k"} }, healthOptions, true, &http.Client{}, func() int64 { return clock })
	health.Tick(context.Background())
	if len(llm.Calls()) != 0 {
		t.Fatal("checked while idle")
	}
	health.Touch()
	clock = 5000
	health.Tick(context.Background())
	calls := llm.Calls()
	if len(calls) != 1 || calls[0].Path != "/v1/models" || calls[0].Header.Get("Authorization") != "Bearer k" || health.Value() != "ok" {
		t.Fatalf("check %v %s", calls, health.Value())
	}
	clock = 20_000
	health.Tick(context.Background())
	if len(llm.Calls()) != 1 {
		t.Error("checked after the active window")
	}
}

func TestHealthDropsToMVPWithAFallbackAndRestoresTheLevel(t *testing.T) {
	var clock int64
	up := false
	llm := newFakeLLM(t, func(_ llmCall, w http.ResponseWriter, _ *http.Request) {
		if !up {
			w.WriteHeader(503)
		}
	})
	health := NewLlmHealth(func() LlmTarget { return LlmTarget{BaseURL: llm.URL} }, healthOptions, true, &http.Client{}, func() int64 { return clock })
	health.Check(context.Background())
	if health.Value() != "degraded" || health.EffectiveLevel(LevelGoal) != LevelMVP || !health.SkipPrimary() {
		t.Fatalf("down: %s %s %v", health.Value(), health.EffectiveLevel(LevelGoal), health.SkipPrimary())
	}
	clock = 6000
	if health.SkipPrimary() {
		t.Error("still skipping after retryAfterMs")
	}
	up = true
	health.Check(context.Background())
	if health.EffectiveLevel(LevelGoal) != LevelGoal || health.Value() != "ok" {
		t.Errorf("up: %s %s", health.Value(), health.EffectiveLevel(LevelGoal))
	}
}

func TestHealthWithoutAFallbackReportsUnavailableAndKeepsTrying(t *testing.T) {
	health := NewLlmHealth(func() LlmTarget { return LlmTarget{BaseURL: "http://127.0.0.1:1"} }, healthOptions, false, &http.Client{}, func() int64 { return 0 })
	health.Check(context.Background())
	if health.Value() != "unavailable" || health.EffectiveLevel(LevelGoal) != LevelGoal || health.SkipPrimary() {
		t.Errorf("%s %s %v", health.Value(), health.EffectiveLevel(LevelGoal), health.SkipPrimary())
	}
}

func TestUnhealthyMainModelServesLaterTurnsFromTheFallback(t *testing.T) {
	primary := newFakeLLM(t, func(_ llmCall, w http.ResponseWriter, _ *http.Request) { w.WriteHeader(503) })
	fallback := newFakeLLM(t, okStream("Xin chào"))
	app := buildApp(t, map[string]any{
		"fallbackLlm":  map[string]any{"baseUrl": fallback.URL, "model": "qwen3:1.7b"},
		"featureLevel": map[string]any{"TECHNICIAN": "GOAL", "CUSTOMER": "GOAL"},
	}, primary, nil)
	body := map[string]any{"messages": []any{userMessage("chào")}}
	if got := app.chat(techToken, body, nil).Header().Get("X-Assistant-Feature-Level"); got != "MVP" {
		t.Fatalf("level %s", got)
	}
	mainCalls := func() int {
		n := 0
		for _, call := range primary.Calls() {
			if call.Path == "/v1/chat/completions" && call.Body["messages"] != nil && len(call.Body["messages"].([]any)) > 0 {
				n++
			}
		}
		return n
	}
	if mainCalls() != 1 {
		t.Fatalf("main calls %d", mainCalls())
	}
	app.chat(techToken, body, nil)
	if mainCalls() != 1 {
		t.Errorf("main model asked again: %d", mainCalls())
	}
	config := decodeJSON(t, app.do(http.MethodGet, base+"/config", techToken, nil, nil))
	if config["feature_level"] != "MVP" || config["configured_feature_level"] != "GOAL" || config["llm_status"] != "degraded" {
		t.Errorf("config %v", config)
	}
	if strings.Contains(strings.Join(toolNames(t, fallback.Calls()[0]), ","), "record") {
		t.Error("tools sent to the fallback")
	}
}
