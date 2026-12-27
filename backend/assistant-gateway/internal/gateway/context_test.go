package gateway

import (
	"net/http"
	"strings"
	"testing"
)

func turn(question, answer string) []clientMessage {
	return []clientMessage{{Role: "user", Content: question}, {Role: "assistant", Content: answer}}
}

func TestFitContextKeepsEverythingThatFits(t *testing.T) {
	messages := append(turn("a", "b"), clientMessage{Role: "user", Content: "c"})
	kept, dropped := fitContext("system", nil, messages, 1000)
	if len(kept) != 3 || dropped != 0 {
		t.Errorf("kept %d dropped %d", len(kept), dropped)
	}
}

func TestFitContextDropsWholeOldTurnsAndNeverTheNewest(t *testing.T) {
	long := strings.Repeat("x", 3000) // ~1000 tokens
	var messages []clientMessage
	messages = append(messages, turn(long, long)...)
	// A tool call stays with its result: the second turn is user, assistant with a tool call, tool, assistant.
	messages = append(messages, clientMessage{Role: "user", Content: long},
		clientMessage{Role: "assistant", ToolCalls: []byte(`[{"function":{"name":"get_repair_record","arguments":{"repair_id":7}}}]`)},
		clientMessage{Role: "tool", ToolName: "get_repair_record", Content: long}, clientMessage{Role: "assistant", Content: "ok"})
	messages = append(messages, clientMessage{Role: "user", Content: "phiếu 7 thế nào?"})

	kept, dropped := fitContext("system", nil, messages, 2500)
	if dropped != 2 || kept[0].Role != "user" || kept[1].ToolCalls == nil || kept[2].Role != "tool" {
		t.Errorf("dropped %d, kept %+v", dropped, kept)
	}
	kept, dropped = fitContext("system", nil, messages, 100)
	if len(kept) != 1 || kept[0].Content != "phiếu 7 thế nào?" || dropped != len(messages)-1 {
		t.Errorf("newest turn only: dropped %d, kept %+v", dropped, kept)
	}
}

func TestFitContextCountsTheToolDefinitions(t *testing.T) {
	tool := OllamaTool{Type: "function"}
	tool.Function.Name, tool.Function.Description, tool.Function.Parameters = "x", strings.Repeat("y", 3000), []byte(`{}`)
	tools := []OllamaTool{tool}
	messages := append(turn("a", "b"), clientMessage{Role: "user", Content: "c"})
	if _, dropped := fitContext("system", tools, messages, 900); dropped != 2 {
		t.Errorf("tool definitions not counted: dropped %d", dropped)
	}
}

func TestLongConversationIsTrimmedAndLoggedWithTheTurnMetrics(t *testing.T) {
	llm := newFakeLLM(t, func(_ llmCall, w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(ndjson(
			map[string]any{"message": map[string]any{"role": "assistant", "content": "Chào"}, "done": false},
			map[string]any{"message": map[string]any{"role": "assistant", "content": ""}, "done": true, "done_reason": "stop",
				"prompt_eval_count": 900, "eval_count": 3, "load_duration": 2_000_000_000, "prompt_eval_duration": 500_000_000, "eval_duration": 90_000_000},
		)))
	})
	app := buildApp(t, map[string]any{"numCtx": 3000, "numPredict": 500, "contextMarginTokens": 100,
		"featureLevel": map[string]any{"TECHNICIAN": "MVP", "CUSTOMER": "MVP"}}, llm, nil)
	app.do(http.MethodPut, base+"/consent", customerToken, map[string]any{"granted": true}, nil)
	long := strings.Repeat("dài ", 600)
	var messages []any
	for range 6 {
		messages = append(messages, userMessage(long), map[string]any{"role": "assistant", "content": long})
	}
	messages = append(messages, userMessage("câu mới nhất"))
	if response := app.chat(customerToken, map[string]any{"messages": messages}, nil); response.Code != 200 {
		t.Fatalf("chat %d %s", response.Code, response.Body)
	}
	sent := llm.Calls()[0].Body["messages"].([]any)
	if last := sent[len(sent)-1].(map[string]any); last["content"] != "câu mới nhất" || len(sent) >= len(messages)+1 {
		t.Errorf("sent %d messages (of %d), last %v", len(sent), len(messages)+1, last)
	}
	ops := readLog(t, app.dataDir, "ops")
	call := ops[len(ops)-1]
	if call["dropped_messages"] == nil || call["done_reason"] != "stop" || call["load_ms"] != float64(2000) ||
		call["prompt_eval_ms"] != float64(500) || call["eval_ms"] != float64(90) {
		t.Errorf("ops %v", call)
	}
	logged := readLog(t, app.dataDir, "llm_calls")[0]["messages"].([]any)
	if len(logged) != len(sent)-1 {
		t.Errorf("llm_calls logged %d messages, the model saw %d (plus system)", len(logged), len(sent)-1)
	}
}

func TestContextSettingsMustLeaveRoomForThePrompt(t *testing.T) {
	file := fileConfig(t)
	file["contextMarginTokens"] = float64(16000)
	if _, err := load(t, secrets, file); err == nil || !strings.Contains(err.Error(), `"numPredict" + "contextMarginTokens" phải nhỏ hơn "numCtx"`) {
		t.Errorf("err %v", err)
	}
}

func TestLastTurnsKeepsTheNewestWholeTurns(t *testing.T) {
	var messages []clientMessage
	for range 5 {
		messages = append(messages, turn("q", "a")...)
	}
	messages = append(messages, clientMessage{Role: "user", Content: "mới nhất"})
	kept := lastTurns(messages, 4)
	if len(kept) != 3 || kept[0].Role != "user" || kept[2].Content != "mới nhất" {
		t.Errorf("kept %+v", kept)
	}
	if got := lastTurns(messages, 100); len(got) != len(messages) {
		t.Errorf("under the limit: kept %d of %d", len(got), len(messages))
	}
}

func TestMoreThanMaxMessagesIsTrimmedNotRefused(t *testing.T) {
	llm := newFakeLLM(t, okStream("ok"))
	app := buildApp(t, map[string]any{"maxMessages": 5, "featureLevel": map[string]any{"TECHNICIAN": "MVP", "CUSTOMER": "MVP"}}, llm, nil)
	var messages []any
	for range 10 {
		messages = append(messages, userMessage("q"), map[string]any{"role": "assistant", "content": "a"})
	}
	messages = append(messages, userMessage("mới nhất"))
	if response := app.chat(customerToken, map[string]any{"messages": messages}, nil); response.Code != 200 {
		t.Fatalf("chat %d %s", response.Code, response.Body)
	}
	sent := llm.Calls()[0].Body["messages"].([]any)
	if len(sent) != 1+5 || sent[len(sent)-1].(map[string]any)["content"] != "mới nhất" {
		t.Errorf("sent %d messages", len(sent))
	}
}
