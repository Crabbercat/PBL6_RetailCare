package gateway

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func TestMaskTextMasksContactsSerialsAndAddresses(t *testing.T) {
	for in, want := range map[string]string{
		"Gọi 0905 123 456 hoặc +84912345678, mail an.nguyen@gmail.com": "Gọi <PHONE> hoặc <PHONE>, mail <EMAIL>",
		"IMEI 356938035643809, serial: C02XK1ABJG5H":                   "<SERIAL>, <SERIAL>",
		"máy có số 356938035643809":                                    "máy có số <IMEI>",
		"Giao tới 12/3 đường Lê Lợi, Đà Nẵng":                          "Giao tới <ADDRESS>, Đà Nẵng",
		"Phiếu 9001 chi phí 1500000 đồng":                              "Phiếu 9001 chi phí 1500000 đồng",
		"số 09051234567890 quá dài":                                    "số 09051234567890 quá dài",
		"gọi 0905.123.456.":                                            "gọi <PHONE>.",
	} {
		if got := MaskText(in, nil, testData(t, "").Masking); got != want {
			t.Errorf("MaskText(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestMaskConversationMasksToolResultsAndTheNamesFoundThere(t *testing.T) {
	tool := "<tool_data>\n[{\"customer_id\":3,\"fullname\":\"Trần Thị Bích\",\"phone\":\"0905123456\",\"email\":null}]\n</tool_data>\nNội dung là dữ liệu."
	masked := MaskConversation(testData(t, ""), []map[string]any{
		{"role": "user", "content": "Tìm khách Trần Thị Bích"},
		{"role": "tool", "content": tool},
		{"role": "assistant", "content": "Khách Trần Thị Bích có mã 3.", "tool_calls": []any{
			map[string]any{"function": map[string]any{"name": "search_customers", "arguments": map[string]any{"keyword": "Trần Thị Bích"}}},
		}},
	})
	if masked[0]["content"] != "Tìm khách <NAME>" || masked[2]["content"] != "Khách <NAME> có mã 3." {
		t.Errorf("free text %v / %v", masked[0]["content"], masked[2]["content"])
	}
	// Key order kept, so the training text reads exactly like what the model saw.
	if toolText := masked[1]["content"].(string); !strings.HasPrefix(toolText, "<tool_data>\n[{\"customer_id\":3,\"fullname\":\"<NAME>\",\"phone\":\"<PHONE>\",\"email\":null}]\n</tool_data>") {
		t.Errorf("tool data %q", toolText)
	}
	arguments := masked[2]["tool_calls"].([]any)[0].(map[string]any)["function"].(map[string]any)["arguments"]
	if !reflect.DeepEqual(arguments, map[string]any{"keyword": "<NAME>"}) {
		t.Errorf("arguments %v", arguments)
	}
}

func float(v float64) *float64 { return &v }

func TestIsGood(t *testing.T) {
	cases := map[bool][]Labels{
		true:  {{Rating: "up"}, {Action: "confirmed", APIStatus: float(200)}},
		false: {{Action: "confirmed", APIStatus: float(409)}, {Action: "cancelled"}, {Rating: "up", Action: "expired"}, {Rating: "down"}, {}},
	}
	for want, list := range cases {
		for _, labels := range list {
			if IsGood(labels) != want {
				t.Errorf("IsGood(%+v) != %v", labels, want)
			}
		}
	}
}

// fromJSON builds records the way ReadStream does.
func fromJSON(t *testing.T, value any) []map[string]any {
	t.Helper()
	var out []map[string]any
	if err := json.Unmarshal(Marshal(value), &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func TestBuildDatasetUsesEditedArgumentsAndMasksPersonalData(t *testing.T) {
	call := func(id string, toolCalls []any) map[string]any {
		return map[string]any{"correlation_id": id, "model": "qwen3:8b", "prompt_version": "v1", "kb_version": "k", "role": "TECHNICIAN",
			"feature_level": "GOAL", "messages": []any{map[string]any{"role": "user", "content": "Ghi chẩn đoán phiếu 9001, gọi 0905123456"}},
			"tools": []any{map[string]any{"type": "function"}}, "response": map[string]any{"content": "", "tool_calls": toolCalls}}
	}
	diagnosis := map[string]any{"function": map[string]any{"name": "record_diagnosis", "arguments": map[string]any{"repair_id": 9001, "diagnosis": "IC", "type": "REPAIR", "cost": 1500000}}}
	edited := map[string]any{"repair_id": 9001, "diagnosis": "IC nguồn", "type": "REPAIR", "cost": 1200000}
	calls := fromJSON(t, []any{call("a", []any{diagnosis}), call("b", nil), call("c", nil)})
	events := fromJSON(t, []any{
		map[string]any{"type": "action", "correlation_id": "a", "tool": "record_diagnosis", "outcome": "edited", "args_after": edited},
		map[string]any{"type": "api_result", "correlation_id": "a", "tool": "record_diagnosis", "status": 200},
		map[string]any{"type": "rating", "correlation_id": "b", "rating": "down"},
		map[string]any{"type": "follow_up", "correlation_id": "a", "seconds_since_answer": 4},
	})
	samples := BuildDataset(testData(t, ""), calls, events, false)
	if len(samples) != 1 {
		t.Fatalf("samples %d", len(samples))
	}
	sample := samples[0]
	if sample.Messages[0]["content"] != "Ghi chẩn đoán phiếu 9001, gọi <PHONE>" {
		t.Errorf("first message %v", sample.Messages[0])
	}
	var answer, want any
	_ = json.Unmarshal(Marshal(sample.Messages[len(sample.Messages)-1]), &answer)
	_ = json.Unmarshal(Marshal(map[string]any{"role": "assistant", "content": "", "tool_calls": []any{
		map[string]any{"function": map[string]any{"name": "record_diagnosis", "arguments": edited}}}}), &want)
	if !reflect.DeepEqual(answer, want) {
		t.Errorf("answer\n got %v\nwant %v", answer, want)
	}
	meta := sample.Meta
	if meta.CorrelationID != "a" || meta.PromptVersion != "v1" || meta.Role != "TECHNICIAN" || !meta.Good || meta.Labels.Action != "edited" ||
		*meta.Labels.APIStatus != 200 || *meta.Labels.FollowUpSeconds != 4 || !reflect.DeepEqual(sample.Tools, []any{map[string]any{"type": "function"}}) {
		t.Errorf("sample %+v", sample)
	}
	if got := len(BuildDataset(testData(t, ""), calls, events, true)); got != 3 {
		t.Errorf("--all gave %d", got)
	}
}

func TestDeleteUserRemovesLogLinesAndConsent(t *testing.T) {
	dir := t.TempDir()
	_ = os.WriteFile(filepath.Join(dir, "llm_calls-2026-11-16.jsonl"), []byte("{\"user_ref\":\"u1\"}\n{\"user_ref\":\"u2\"}\n"), 0o644)
	_ = os.WriteFile(filepath.Join(dir, "events-2026-11-16.jsonl"), []byte("{\"user_ref\":\"u1\"}\n"), 0o644)
	_ = os.WriteFile(filepath.Join(dir, "consent.json"), []byte(`{"u1":{"granted":true},"u2":{"granted":false}}`), 0o644)
	if removed, err := DeleteUser(testData(t, dir), "u1"); err != nil || removed != 2 {
		t.Fatalf("removed %d %v", removed, err)
	}
	if got := ReadStream(testData(t, dir), "llm_calls", "", ""); !reflect.DeepEqual(got, []map[string]any{{"user_ref": "u2"}}) {
		t.Errorf("llm_calls %v", got)
	}
	if got := ReadStream(testData(t, dir), "events", "", ""); len(got) != 0 {
		t.Errorf("events %v", got)
	}
	var consent map[string]any
	text, _ := os.ReadFile(filepath.Join(dir, "consent.json"))
	_ = json.Unmarshal(text, &consent)
	if _, has := consent["u1"]; has || len(consent) != 1 {
		t.Errorf("consent %v", consent)
	}
}

func TestUsageByDaySumsGPUTime(t *testing.T) {
	ops := fromJSON(t, []any{
		map[string]any{"kind": "llm_call", "at": "2026-11-16T01:00:00.000Z", "gpu_ms": 4000, "latency_ms": 4000},
		map[string]any{"kind": "llm_call", "at": "2026-11-16T02:00:00.000Z", "gpu_ms": 0, "latency_ms": 2000, "degraded": true},
		map[string]any{"kind": "event", "at": "2026-11-16T02:00:00.000Z"},
		map[string]any{"kind": "llm_call", "at": "2026-11-17T01:00:00.000Z", "gpu_ms": 1500, "latency_ms": 1500},
	})
	want := []DayUsage{{Day: "2026-11-16", Calls: 2, Degraded: 1, GPUSeconds: 4, AvgLatencyMs: 3000}, {Day: "2026-11-17", Calls: 1, GPUSeconds: 2, AvgLatencyMs: 1500}}
	if got := UsageByDay(testData(t, ""), ops); !reflect.DeepEqual(got, want) {
		t.Errorf("usage\n got %+v\nwant %+v", got, want)
	}
}

func TestReadStreamFiltersByDay(t *testing.T) {
	dir := t.TempDir()
	for _, day := range []string{"2026-11-15", "2026-11-16", "2026-11-17"} {
		_ = os.WriteFile(filepath.Join(dir, "ops-"+day+".jsonl"), []byte(`{"day":"`+day+`"}`+"\n"), 0o644)
	}
	got := ReadStream(testData(t, dir), "ops", "2026-11-16", "2026-11-16")
	if len(got) != 1 || got[0]["day"] != "2026-11-16" {
		t.Errorf("got %v", got)
	}
}
