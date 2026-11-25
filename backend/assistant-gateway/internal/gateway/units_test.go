package gateway

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
	"unicode/utf8"
)

var (
	kbDir      = filepath.Join(dataRoot, "kb")
	promptsDir = filepath.Join(dataRoot, "prompts")
	contract   = filepath.Join(dataRoot, "contract", "tools.json")
)

func nowSeconds() float64 { return float64(time.Now().Unix()) }

func TestVerifyAccessToken(t *testing.T) {
	claims, ok := VerifyAccessToken(accessToken(7, 3), testSecret, "access", nowSeconds())
	if !ok || claims != (AccessClaims{UserID: 7, RoleID: 3}) {
		t.Errorf("valid token: %v %v", claims, ok)
	}
	valid := map[string]any{"sub": "7", "role_id": 3, "type": "access", "exp": 9e9}
	refresh := map[string]any{"sub": "7", "role_id": 3, "type": "refresh", "exp": 9e9}
	for name, token := range map[string]string{
		"wrong secret":  signToken(valid, "other", "HS256"),
		"refresh token": signToken(refresh, testSecret, "HS256"),
		"expired":       accessTokenExp(7, 3, -1),
		"alg none":      signToken(valid, testSecret, "none"),
		"garbage":       "a.b.c",
		"not a jwt":     "abc",
	} {
		if _, ok := VerifyAccessToken(token, testSecret, "access", nowSeconds()); ok {
			t.Errorf("accepted %s", name)
		}
	}
}

func TestKnowledgeBaseSkipsEmptyFilesAndFiltersByAudience(t *testing.T) {
	kb, err := LoadKnowledgeBase(kbDir, 12)
	if err != nil {
		t.Fatal(err)
	}
	var paths []string
	for _, doc := range kb.Docs {
		paths = append(paths, doc.Path)
	}
	slices.Sort(paths)
	if strings.Join(paths, ",") != "process/error-codes.md,process/status-transitions.md,process/use-cases.md" {
		t.Errorf("paths %v", paths)
	}
	if len(DocsFor(kb, Customer)) != 3 {
		t.Errorf("customer docs %d", len(DocsFor(kb, Customer)))
	}
}

func TestKnowledgeBaseRefusesFilesWithoutAudience(t *testing.T) {
	dir := t.TempDir()
	_ = os.WriteFile(filepath.Join(dir, "a.md"), []byte("---\ntitle: A\nstatus: PUBLISHED\n---\nTài liệu nội bộ\n"), 0o644)
	if _, err := LoadKnowledgeBase(dir, 12); err == nil || !strings.Contains(err.Error(), `"audience" phải là`) {
		t.Errorf("err %v", err)
	}
}

func TestKnowledgeBasePublishesByStatus(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "a.md")
	_ = os.WriteFile(file, []byte("---\ntitle: A\naudience: TECHNICIAN\nstatus: EMPTY # chưa có\n---\nNội dung\n"), 0o644)
	if kb, _ := LoadKnowledgeBase(dir, 12); len(kb.Docs) != 0 {
		t.Errorf("EMPTY loaded")
	}
	_ = os.WriteFile(file, []byte("---\ntitle: A\naudience: TECHNICIAN\nstatus: PUBLISHED\n---\nNội dung\n"), 0o644)
	kb, err := LoadKnowledgeBase(dir, 12)
	if err != nil || len(DocsFor(kb, Technician)) != 1 || len(DocsFor(kb, Customer)) != 0 {
		t.Errorf("published: %v %v", kb, err)
	}
}

func TestPromptBuilder(t *testing.T) {
	kb, _ := LoadKnowledgeBase(kbDir, 12)
	builder := NewPromptBuilder(promptsDir, "v1", testTexts(t), kb, 3500)
	technician, _ := builder.Build(Technician, LevelMVP, nil)
	if !strings.Contains(technician, "Kỹ thuật viên") || !strings.Contains(technician, "Chờ khách hàng xác nhận") {
		t.Error("technician prompt lacks role or KB")
	}
	if again, _ := builder.Build(Technician, LevelMVP, nil); again != technician {
		t.Error("prompt not stable")
	}
	customer, _ := builder.Build(Customer, LevelMVP, nil)
	goal, _ := builder.Build(Customer, LevelGoal, nil)
	if !strings.Contains(customer, "Khách hàng") || !strings.Contains(customer, "KHÔNG có công cụ") || !strings.Contains(goal, "thẻ xác nhận") {
		t.Error("level rules missing")
	}
}

func TestToolContract(t *testing.T) {
	tools, err := LoadToolContract(contract)
	if err != nil {
		t.Fatal(err)
	}
	names := func(role UserRole, level FeatureLevel) []string {
		var out []string
		for _, tool := range ToolsFor(tools, role, level) {
			out = append(out, tool.Name)
		}
		return out
	}
	if len(names(Technician, LevelMVP)) != 0 || len(names(Technician, LevelOff)) != 0 {
		t.Error("tools below GOAL_R")
	}
	if slices.Contains(names(Customer, LevelGoalR), "submit_customer_decision") || slices.Contains(names(Customer, LevelGoal), "search_customers") {
		t.Error("wrong tools for the customer")
	}
	read := names(Technician, LevelGoalR)
	slices.Sort(read)
	if strings.Join(read, ",") != "get_repair_history,get_repair_record,get_service_request,list_service_requests,search_customers,search_product_variants" {
		t.Errorf("technician reads %v", read)
	}
	if len(names(Technician, LevelGoal)) != 10 || len(names(Customer, LevelGoal)) != 4 {
		t.Errorf("GOAL counts %d %d", len(names(Technician, LevelGoal)), len(names(Customer, LevelGoal)))
	}
	for _, tool := range tools {
		var parameters struct {
			Type       string         `json:"type"`
			Properties map[string]any `json:"properties"`
		}
		_ = json.Unmarshal(tool.Parameters, &parameters)
		if parameters.Type != "object" || parameters.Properties["created_by"] != nil || parameters.Properties["updated_by"] != nil {
			t.Errorf("%s parameters", tool.Name)
		}
		// A customer's own customer_id comes from the session; only the technician's create request names a customer.
		if slices.Contains(tool.Roles, Customer) && parameters.Properties["customer_id"] != nil {
			t.Errorf("%s asks the model for customer_id", tool.Name)
		}
	}
	ollama := ToOllamaTool(tools[0])
	if ollama.Type != "function" || ollama.Function.Name != tools[0].Name || string(ollama.Function.Parameters) != string(tools[0].Parameters) {
		t.Errorf("ollama tool %v", ollama)
	}
}

func TestBrokenToolContractReportsEveryProblem(t *testing.T) {
	file := filepath.Join(t.TempDir(), "tools.json")
	_ = os.WriteFile(file, Marshal(map[string]any{"tools": []any{
		map[string]any{"name": "get_x", "kind": "read", "roles": []string{"CUSTOMER"}, "description": "d", "parameters": map[string]any{"type": "object"}},
		map[string]any{"name": "get_x", "kind": "delete", "roles": []string{"ADMIN"}, "description": "", "parameters": map[string]any{"type": "string"}, "extra": 1},
	}}), 0o644)
	_, err := LoadToolContract(file)
	var configErr *ConfigError
	if !errors.As(err, &configErr) {
		t.Fatalf("err %v", err)
	}
	want := []string{
		`tools[1] (get_x): khóa lạ "extra"`, `tools[1] (get_x): trùng tên`, `tools[1] (get_x): "kind" phải là read hoặc write`,
		`tools[1] (get_x): "roles" phải là mảng khác rỗng gồm TECHNICIAN, CUSTOMER`, `tools[1] (get_x): "description" phải là chuỗi không rỗng`,
		`tools[1] (get_x): "parameters" phải là JSON Schema có "type": "object"`,
	}
	var got []string
	for _, problem := range configErr.Problems {
		got = append(got, strings.TrimPrefix(problem, file+": "))
	}
	if !slices.Equal(got, want) {
		t.Errorf("problems\n got %q\nwant %q", got, want)
	}
	_ = os.WriteFile(file, []byte("[]"), 0o644)
	if _, err := LoadToolContract(file); err == nil || !strings.Contains(err.Error(), `phải là { "tools": [...] }`) {
		t.Errorf("array root: %v", err)
	}
}

var secrets = map[string]string{"JWT_SECRET": "x", "LOG_HASH_SECRET": "x"}

func withEnv(extra map[string]string) map[string]string {
	env := map[string]string{"JWT_SECRET": "x", "LOG_HASH_SECRET": "x"}
	for key, value := range extra {
		env[key] = value
	}
	return env
}

func load(t *testing.T, env map[string]string, file map[string]any) (*Config, error) {
	t.Helper()
	return LoadConfig(env, file)
}

func problemsOf(t *testing.T, err error) []string {
	t.Helper()
	var configErr *ConfigError
	if !errors.As(err, &configErr) {
		t.Fatalf("expected a ConfigError, got %v", err)
	}
	return configErr.Problems
}

func TestConfigLoadsTheCommittedFile(t *testing.T) {
	config, err := load(t, secrets, fileConfig(t))
	if err != nil {
		t.Fatal(err)
	}
	if config.LlmAPIFile != "llm-api/config.json" {
		t.Errorf("llmApiFile %q", config.LlmAPIFile)
	}
	if config.FeatureLevel[Technician] != LevelGoal || config.FeatureLevel[Customer] != LevelGoal || config.Think != nil || config.FallbackLLM != nil {
		t.Errorf("config %+v", config)
	}
}

func TestLlmAPIFileIsReadAndEnvOverridesItButBlankDoesNot(t *testing.T) {
	path := writeLlmAPI(t, llmAPI("https://x.modal.run/", "k", "qwen3:8b"))
	source, err := OpenLlmSource(path, secrets)
	if err != nil || source.Current() != (LlmTarget{BaseURL: "https://x.modal.run", APIKey: "k", Model: "qwen3:8b"}) {
		t.Errorf("remote %v %v", source, err)
	}
	local := writeLlmAPI(t, llmAPI("http://localhost:11434", nil, "qwen3:4b-instruct"))
	over, _ := OpenLlmSource(local, withEnv(map[string]string{"LLM_BASE_URL": "https://m/", "LLM_API_KEY": "k", "LLM_MODEL": "qwen3:8b"}))
	if over.Current() != (LlmTarget{BaseURL: "https://m", APIKey: "k", Model: "qwen3:8b"}) {
		t.Errorf("env %v", over.Current())
	}
	blank, _ := OpenLlmSource(local, withEnv(map[string]string{"LLM_BASE_URL": "", "LLM_API_KEY": " ", "LLM_MODEL": ""}))
	if blank.Current() != (LlmTarget{BaseURL: "http://localhost:11434", Model: "qwen3:4b-instruct"}) {
		t.Errorf("blank env %v", blank.Current())
	}
}

func TestConfigKeepsTheChatModelOutOfTheRepoAndChecksItsFile(t *testing.T) {
	file := fileConfig(t)
	file["llm"] = map[string]any{"baseUrl": "http://x", "model": "m"}
	if _, err := load(t, secrets, file); err == nil || !strings.Contains(err.Error(), `config.json: khóa lạ "llm"`) {
		t.Errorf("err %v", err)
	}
	path := writeLlmAPI(t, map[string]any{"llm": map[string]any{"baseUrl": "", "key": "k"}, "extra": 1})
	_, err := OpenLlmSource(path, secrets)
	want := []string{
		path + `: khóa lạ "extra"`, path + `: khóa lạ "llm.key"`,
		path + `: "llm.baseUrl" phải là chuỗi không rỗng`, path + `: thiếu "llm.model"`,
		path + `: thiếu "llm.apiKey" (chuỗi, hoặc null khi không cần khoá)`,
	}
	if got := problemsOf(t, err); !slices.Equal(got, want) {
		t.Errorf("problems\n got %q\nwant %q", got, want)
	}
	if _, err := OpenLlmSource(writeLlmAPI(t, []any{}), secrets); err == nil || !strings.Contains(err.Error(), "phải là object") {
		t.Errorf("array file: %v", err)
	}
	missing := filepath.Join(t.TempDir(), "config.json")
	if _, err := OpenLlmSource(missing, secrets); err == nil || !strings.Contains(err.Error(), "không tìm thấy "+missing+": chạy scripts/connect-llm.sh") {
		t.Errorf("missing file: %v", err)
	}
}

func TestConfigRequiresSecretsAndRejectsInvalidOrUnknownSettings(t *testing.T) {
	if _, err := load(t, map[string]string{"LOG_HASH_SECRET": "x"}, fileConfig(t)); err == nil || !strings.Contains(err.Error(), "JWT_SECRET") {
		t.Errorf("missing secret: %v", err)
	}
	cases := map[string]func(map[string]any){
		"featureLevel.TECHNICIAN": func(f map[string]any) { f["featureLevel"] = map[string]any{"TECHNICIAN": "MAX", "CUSTOMER": "MVP"} },
		"numCtx":                  func(f map[string]any) { f["numCtx"] = "8192" },
		`khóa lạ "chatModel"`:     func(f map[string]any) { f["chatModel"] = "x" },
		"maxBodyBytes":            func(f map[string]any) { delete(f, "maxBodyBytes") },
	}
	for want, change := range cases {
		file := fileConfig(t)
		change(file)
		if _, err := load(t, secrets, file); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%s: %v", want, err)
		}
	}
}

func TestConfigListsEveryProblemAtOnce(t *testing.T) {
	file := fileConfig(t)
	delete(file, "health")
	delete(file, "port")
	file["numCtx"] = "x"
	_, err := LoadConfig(map[string]string{}, file)
	got := problemsOf(t, err)
	for _, want := range []string{`config.json: thiếu "health"`, `config.json: thiếu "port"`, `config.json: "numCtx" phải là số nguyên ≥ 0`,
		".env: thiếu JWT_SECRET", ".env: thiếu LOG_HASH_SECRET"} {
		if !slices.Contains(got, want) {
			t.Errorf("missing %q in %q", want, got)
		}
	}
	// A missing object is reported once, not key by key.
	for _, problem := range got {
		if strings.Contains(problem, "health.") {
			t.Errorf("reported a key of the missing object: %s", problem)
		}
	}
}

func TestConfigErrorBoxStandsOut(t *testing.T) {
	box := FormatConfigError("KHÔNG KHỞI ĐỘNG ĐƯỢC", []string{".env: thiếu JWT_SECRET"}, "Sửa rồi chạy lại.", false)
	lines := strings.Split(box, "\n")
	if !strings.HasPrefix(lines[0], "┏━") || !strings.HasPrefix(lines[len(lines)-1], "┗━") || !strings.Contains(box, "• .env: thiếu JWT_SECRET") {
		t.Errorf("box\n%s", box)
	}
	for _, line := range lines {
		if utf8.RuneCountInString(line) != utf8.RuneCountInString(lines[0]) {
			t.Errorf("unaligned line %q", line)
		}
	}
	if !strings.HasPrefix(FormatConfigError("X", []string{"y"}, "z", true), "\x1b[1;31m") {
		t.Error("no color")
	}
}

func TestConfigEnvOverridesAnyKeyNamedAfterItsPath(t *testing.T) {
	config, err := load(t, withEnv(map[string]string{
		"PORT": "9000", "LLM_API_FILE": "elsewhere.json", "THINK": "false", "FEATURE_LEVEL_CUSTOMER": "MVP", "RAG_MIN_SCORE": "0.6",
		"CORS_ORIGINS": "https://a.example, https://b.example", "FALLBACK_LLM": `{"baseUrl":"http://cpu:11434","model":"qwen3:1.7b"}`,
	}), fileConfig(t))
	if err != nil {
		t.Fatal(err)
	}
	if config.Port != 9000 || config.LlmAPIFile != "elsewhere.json" || config.Think == nil || *config.Think || config.FeatureLevel[Customer] != LevelMVP ||
		config.FeatureLevel[Technician] != LevelGoal || config.Rag.MinScore != 0.6 ||
		!slices.Equal(config.CorsOrigins, []string{"https://a.example", "https://b.example"}) ||
		config.FallbackLLM == nil || *config.FallbackLLM != (LlmTarget{BaseURL: "http://cpu:11434", Model: "qwen3:1.7b"}) {
		t.Errorf("config %+v", config)
	}
}

func TestConfigAcceptsAKeyMissingFromTheFileWhenItsEnvVarIsSet(t *testing.T) {
	file := fileConfig(t)
	delete(file, "numCtx")
	if config, err := load(t, withEnv(map[string]string{"NUM_CTX": "4096"}), file); err != nil || config.NumCtx != 4096 {
		t.Errorf("NUM_CTX: %v %v", config, err)
	}
	if _, err := load(t, withEnv(map[string]string{"NUM_CTX": "nhiều"}), fileConfig(t)); err == nil || !strings.Contains(err.Error(), `"numCtx" phải là số nguyên ≥ 0`) {
		t.Errorf("bad NUM_CTX: %v", err)
	}
	if _, err := load(t, withEnv(map[string]string{"FALLBACK_LLM": "{oops"}), fileConfig(t)); err == nil || !strings.Contains(err.Error(), "FALLBACK_LLM: không phải JSON hợp lệ") {
		t.Errorf("bad FALLBACK_LLM: %v", err)
	}
}

func TestOriginPatterns(t *testing.T) {
	if !OriginAllowed("http://localhost:5174", []string{"http://localhost:*"}) || OriginAllowed("http://evil.com", []string{"http://localhost:*"}) ||
		OriginAllowed("http://localhost.evil.com:1", []string{"http://localhost:*"}) {
		t.Error("origin matching")
	}
}

func TestRateLimiterSlidingMinute(t *testing.T) {
	var now int64
	limiter := NewRateLimiter(2, 60_000, func() int64 { return now })
	got := []bool{limiter.Allow("a"), limiter.Allow("a"), limiter.Allow("a"), limiter.Allow("b")}
	if !slices.Equal(got, []bool{true, true, false, true}) {
		t.Errorf("got %v", got)
	}
	now = 61_000
	if !limiter.Allow("a") {
		t.Error("window did not slide")
	}
}

func TestInteractionStore(t *testing.T) {
	dir := t.TempDir()
	store, err := NewInteractionStore(testData(t, dir), "secret", 180, func() time.Time { return time.Date(2026, 11, 15, 0, 0, 0, 0, time.UTC) })
	if err != nil {
		t.Fatal(err)
	}
	ref := store.UserRef(7)
	if len(ref) != 32 || strings.Trim(ref, "0123456789abcdef") != "" || ref == store.UserRef(8) {
		t.Errorf("ref %q", ref)
	}
	if store.GetConsent(ref) != nil {
		t.Error("consent before asking")
	}
	_ = store.SetConsent(ref, true, "1")
	reopened, _ := NewInteractionStore(testData(t, dir), "secret", 180, time.Now)
	if consent := reopened.GetConsent(ref); consent == nil || !*consent {
		t.Error("consent not persisted")
	}
	_ = os.WriteFile(filepath.Join(dir, "llm_calls-2026-01-01.jsonl"), []byte("{}\n"), 0o644)
	_ = os.WriteFile(filepath.Join(dir, "llm_calls-2026-11-01.jsonl"), []byte("{}\n"), 0o644)
	if removed, err := store.PurgeExpired(); err != nil || removed != 1 {
		t.Errorf("purged %d %v", removed, err)
	}
	entries, _ := os.ReadDir(dir)
	var names []string
	for _, entry := range entries {
		names = append(names, entry.Name())
	}
	if strings.Join(names, ",") != "consent.json,llm_calls-2026-11-01.jsonl" {
		t.Errorf("files %v", names)
	}
}

func TestUserRefMatchesTheTypeScriptGateway(t *testing.T) {
	// HMAC-SHA256("secret", "7")[:32], as the TS Gateway computed it: existing logs and consent keep working.
	store, _ := NewInteractionStore(testData(t, ""), "secret", 180, time.Now)
	if got := store.UserRef(7); got != "074d7db5790cd48f87f3735d285a3f4c" {
		t.Errorf("user ref %s", got)
	}
}

func TestEnvFileLines(t *testing.T) {
	cases := map[string][3]string{
		"JWT_SECRET=abc":     {"JWT_SECRET", "abc", "ok"},
		"export A = b":       {"A", "b", "ok"},
		`B="x y" # note`:     {"B", "x y", "ok"},
		"C=plain # comment":  {"C", "plain", "ok"},
		"D='#not a comment'": {"D", "#not a comment", "ok"},
		"# comment":          {"", "", ""},
		"":                   {"", "", ""},
		"LLM_API_KEY=":       {"LLM_API_KEY", "", "ok"},
	}
	for line, want := range cases {
		key, value, ok := parseEnvLine(line)
		if (ok && want[2] == "") || (!ok && want[2] != "") || key != want[0] || value != want[1] {
			t.Errorf("%q -> %q %q %v", line, key, value, ok)
		}
	}
}
