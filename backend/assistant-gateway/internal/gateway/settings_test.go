package gateway

import (
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// The values that used to be constants in code now come from config.json and prompts/<version>/texts.json: changing
// them changes the behavior, and a wrong value stops startup.

// section returns a copy of a top-level object of the repo config.json, for overrides.
func section(t *testing.T, key string) map[string]any {
	t.Helper()
	var copied map[string]any
	if err := jsonRoundTrip(fileConfig(t)[key], &copied); err != nil {
		t.Fatal(err)
	}
	return copied
}

func TestAPIContractComesFromConfig(t *testing.T) {
	api := section(t, "api")
	api["basePath"] = "/assistant/v2"
	api["contractVersion"] = 2
	api["headers"] = map[string]any{"correlationId": "X-Trace", "conversationId": "X-Chat", "featureLevel": "X-Level", "tools": "X-Tools"}
	api["toolsOffValue"] = "off"
	api["retryAfterSeconds"] = map[string]any{"rateLimited": 7, "unavailable": 9}
	api["cors"] = map[string]any{"maxAgeSeconds": 42, "allowMethods": []any{"GET", "POST"}, "allowHeaders": []any{"Authorization", "X-Chat"},
		"exposeHeaders": []any{"X-Trace"}}
	auth := section(t, "auth")
	auth["roleByRoleId"] = map[string]any{"9": "CUSTOMER"}
	llm := newFakeLLM(t, okStream("x"))
	app := buildApp(t, map[string]any{"api": api, "auth": auth, "rateLimit": map[string]any{"requests": 1, "windowMs": 60000},
		"featureLevel": map[string]any{"TECHNICIAN": "GOAL", "CUSTOMER": "GOAL"}}, llm, nil)
	customer9 := accessToken(42, 9)

	config := app.do(http.MethodGet, "/assistant/v2/config", customer9, nil, nil)
	if config.Code != 200 || jsonBody(t, config)["contract_version"] != float64(2) || config.Header().Get("X-Trace") == "" {
		t.Fatalf("config %d %s %v", config.Code, config.Body, config.Header())
	}
	if old := app.do(http.MethodGet, base+"/config", customer9, nil, nil); old.Code != 404 {
		t.Errorf("old path still served: %d", old.Code)
	}
	if forbidden := app.do(http.MethodGet, "/assistant/v2/config", customerToken, nil, nil); forbidden.Code != 403 {
		t.Errorf("role_id 4 is no longer mapped: %d", forbidden.Code)
	}

	preflight := app.do(http.MethodOptions, "/assistant/v2/chat", "", nil, map[string]string{"Origin": "http://localhost:5174"})
	header := preflight.Header()
	if header.Get("Access-Control-Max-Age") != "42" || header.Get("Access-Control-Allow-Methods") != "GET,POST" ||
		header.Get("Access-Control-Allow-Headers") != "Authorization,X-Chat" || header.Get("Access-Control-Expose-Headers") != "X-Trace" {
		t.Errorf("preflight %v", header)
	}

	chat := app.do(http.MethodPost, "/assistant/v2/chat", customer9, map[string]any{"messages": []any{userMessage("chào")}},
		map[string]string{"X-Chat": "c-1", "X-Tools": "off"})
	if chat.Code != 200 || chat.Header().Get("X-Level") != "GOAL" || chat.Header().Get("X-Trace") == "" {
		t.Fatalf("chat %d %v", chat.Code, chat.Header())
	}
	var chatCall *llmCall
	for i := range llm.Calls() {
		c := llm.Calls()[i]
		if c.Body["stream"] == true {
			chatCall = &c
			break
		}
	}
	if chatCall == nil {
		t.Fatal("expected streaming chat call")
	}
	if _, has := chatCall.Body["tools"]; has {
		t.Error("X-Tools: off did not turn tools off")
	}
	if got := chatCall.Body["temperature"]; got != 0.2 {
		t.Errorf("expected temperature 0.2 from config.json, got %v", got)
	}
	limited := app.do(http.MethodPost, "/assistant/v2/chat", customer9, map[string]any{"messages": []any{userMessage("chào")}}, nil)
	if limited.Code != 429 || limited.Header().Get("Retry-After") != "7" {
		t.Errorf("rate limited %d, Retry-After %q", limited.Code, limited.Header().Get("Retry-After"))
	}
}

func TestErrorTextsComeFromThePromptVersion(t *testing.T) {
	app := buildApp(t, map[string]any{"featureLevel": map[string]any{"TECHNICIAN": "OFF", "CUSTOMER": "OFF"}}, nil, nil)
	texts := testTexts(t)
	if response := app.do(http.MethodGet, base+"/config", "nope", nil, nil); jsonBody(t, response)["message"] != texts.Errors.InvalidToken {
		t.Errorf("invalid token: %s", response.Body)
	}
	if response := app.chat(customerToken, map[string]any{"messages": []any{userMessage("chào")}}, nil); jsonBody(t, response)["message"] != texts.Errors.Disabled {
		t.Errorf("disabled: %s", response.Body)
	}
}

func TestConfigRejectsWrongMovedSettings(t *testing.T) {
	cases := map[string]func(map[string]any){
		`"temperature" phải là số thực trong [0, 2]`: func(f map[string]any) {
			f["temperature"] = 2.5
		},
		`"cache.enabled" phải là boolean (true | false)`: func(f map[string]any) {
			f["cache"].(map[string]any)["enabled"] = "yes"
		},
		`"cache.ttlSeconds" phải là số nguyên > 0`: func(f map[string]any) {
			f["cache"].(map[string]any)["ttlSeconds"] = float64(0)
		},
		`"data.masking.email.pattern" không phải biểu thức chính quy hợp lệ`: func(f map[string]any) {
			f["data"].(map[string]any)["masking"].(map[string]any)["email"] = map[string]any{"pattern": "(", "replacement": "<EMAIL>"}
		},
		`"auth.roleByRoleId" phải ánh xạ số role_id`: func(f map[string]any) {
			f["auth"].(map[string]any)["roleByRoleId"] = map[string]any{"x": "CUSTOMER"}
		},
		`"data.masking.nameField" phải là một khóa`: func(f map[string]any) {
			f["data"].(map[string]any)["masking"].(map[string]any)["nameField"] = "name"
		},
		`"data.userRefChars" phải ≤ 64`:          func(f map[string]any) { f["data"].(map[string]any)["userRefChars"] = float64(65) },
		`"rag.embedBatch" phải là số nguyên > 0`: func(f map[string]any) { f["rag"].(map[string]any)["embedBatch"] = float64(0) },
		`"api.basePath" phải bắt đầu bằng /`:     func(f map[string]any) { f["api"].(map[string]any)["basePath"] = "api" },
		`"api.cors.allowMethods" phải là mảng chuỗi không rỗng`: func(f map[string]any) {
			f["api"].(map[string]any)["cors"].(map[string]any)["allowMethods"] = []any{}
		},
		`khóa lạ "rateLimitPerMinute"`: func(f map[string]any) { f["rateLimitPerMinute"] = float64(20) },
	}
	for want, change := range cases {
		file := fileConfig(t)
		change(file)
		if _, err := load(t, secrets, file); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%s: %v", want, err)
		}
	}
	// A missing section is one problem, not one per key inside it.
	file := fileConfig(t)
	delete(file, "data")
	_, err := load(t, secrets, file)
	if got := problemsOf(t, err); !slices.Equal(got, []string{`config.json: thiếu "data"`}) {
		t.Errorf("missing data: %q", got)
	}
}

func TestMaskingFollowsTheConfig(t *testing.T) {
	m := testData(t, "").Masking
	m.IMEIDigits, m.IMEIWith = 6, "<SỐ>"
	m.PhonePrefixes, m.PhoneMinDigits, m.PhoneMaxDigits, m.PhoneWith = []string{"+1"}, 10, 10, "<TEL>"
	if got := MaskText("máy 123456, gọi +1 555 123 4567 hoặc 0905123456", nil, m); got != "máy <SỐ>, gọi <TEL> hoặc 0905123456" {
		t.Errorf("custom masking: %q", got)
	}
}

func TestStoreUsesConfiguredFileNamesAndFormats(t *testing.T) {
	data := testData(t, "")
	data.ConsentFile = "agree.json"
	data.Streams.Ops = "metrics"
	data.TimestampLayout = time.RFC3339
	data.UserRefChars = 8
	store, err := NewInteractionStore(data, "secret", 180, func() time.Time { return time.Date(2026, 11, 15, 1, 2, 3, 0, time.UTC) })
	if err != nil {
		t.Fatal(err)
	}
	if ref := store.UserRef(7); ref != "074d7db5" {
		t.Errorf("user ref %q", ref)
	}
	_ = store.SetConsent("u1", true, "1")
	store.LogOps(map[string]any{"kind": "llm_call"})
	if _, err := os.Stat(filepath.Join(data.Dir, "agree.json")); err != nil {
		t.Errorf("consent file: %v", err)
	}
	ops := ReadStream(data, "metrics", "", "")
	if len(ops) != 1 || ops[0]["at"] != "2026-11-15T01:02:03Z" {
		t.Errorf("ops %v", ops)
	}
	if usage := UsageByDay(data, ops); len(usage) != 1 || usage[0].Day != "2026-11-15" {
		t.Errorf("usage %v", usage)
	}
	if removed, err := DeleteUser(data, "u1"); err != nil || removed != 0 {
		t.Errorf("delete %d %v", removed, err)
	}
	if text, _ := os.ReadFile(filepath.Join(data.Dir, "agree.json")); strings.Contains(string(text), "u1") {
		t.Errorf("consent kept u1: %s", text)
	}
}

func TestPromptTextsAreRequiredAndEveryLevelFileIsChecked(t *testing.T) {
	dir := t.TempDir()
	version := filepath.Join(dir, "v9")
	if err := os.MkdirAll(version, 0o755); err != nil {
		t.Fatal(err)
	}
	_ = os.WriteFile(filepath.Join(version, "texts.json"), []byte(`{"kbHeader":"# H","kbDocument":"<d>","errors":{}}`), 0o644)
	_, err := LoadPromptTexts(dir, "v9")
	got := strings.Join(problemsOf(t, err), "\n")
	for _, want := range []string{`thiếu "kbEmpty"`, `thiếu "leakGuard.refusal"`, `thiếu "errors.disabled"`, `"kbDocument" phải có {title} và {body}`} {
		if !strings.Contains(got, want) {
			t.Errorf("missing %q in\n%s", want, got)
		}
	}
	if _, err := LoadPromptTexts(dir, "v8"); err == nil || !strings.Contains(err.Error(), "không tìm thấy") {
		t.Errorf("missing texts.json: %v", err)
	}

	// A prompt version without level-goal.md fails for GOAL (startup builds every role and level).
	source := filepath.Join(dataRoot, "prompts", promptVersion)
	for _, name := range []string{"common.md", "customer.md", "technician.md", "level-mvp.md", "level-goal-r.md", "tools-read.md"} {
		text, _ := os.ReadFile(filepath.Join(source, name))
		_ = os.WriteFile(filepath.Join(version, name), text, 0o644)
	}
	kb, _ := LoadKnowledgeBase(filepath.Join(dataRoot, "kb"), 12)
	builder := NewPromptBuilder(dir, "v9", testTexts(t), kb, 3500)
	if _, err := builder.Build(Customer, LevelGoalR, nil); err != nil {
		t.Errorf("GOAL_R: %v", err)
	}
	if _, err := builder.Build(Customer, LevelGoal, nil); err == nil {
		t.Error("GOAL built without level-goal.md")
	}
}

func TestRateLimiterUsesItsWindow(t *testing.T) {
	now := int64(0)
	limiter := NewRateLimiter(1, 1000, func() int64 { return now })
	if !limiter.Allow("u") || limiter.Allow("u") {
		t.Fatal("first allowed, second refused within the window")
	}
	now = 1001
	if !limiter.Allow("u") {
		t.Error("allowed again after the window")
	}
}
