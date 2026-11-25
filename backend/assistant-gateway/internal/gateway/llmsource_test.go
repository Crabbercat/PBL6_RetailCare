package gateway

import (
	"os"
	"testing"
	"time"
)

// rewrite replaces the chat model file the way connect-llm.sh does (temp file + rename), with a distinct mtime so the
// change is visible even on coarse file system clocks.
func rewrite(t *testing.T, path string, content any, at time.Time) {
	t.Helper()
	temp := path + ".tmp"
	if err := os.WriteFile(temp, Marshal(content), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Chtimes(temp, at, at); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(temp, path); err != nil {
		t.Fatal(err)
	}
}

func TestLlmSourceAppliesAValidChangeAndKeepsTheOldModelOnABrokenOne(t *testing.T) {
	path := writeLlmAPI(t, llmAPI("http://a:11434", nil, "qwen3:4b-instruct"))
	source, err := OpenLlmSource(path, secrets)
	if err != nil {
		t.Fatal(err)
	}
	var changes []LlmTarget
	var reports int
	source.OnChange = func(target LlmTarget) { changes = append(changes, target) }
	source.Reported = func([]string) { reports++ }
	base := time.Now().Add(time.Hour)

	if source.Current().BaseURL != "http://a:11434" || len(changes) != 0 {
		t.Fatalf("unchanged file: %v %v", source.Current(), changes)
	}
	rewrite(t, path, llmAPI("https://b.modal.run", "k", "qwen3:8b"), base)
	want := LlmTarget{BaseURL: "https://b.modal.run", APIKey: "k", Model: "qwen3:8b"}
	if got := source.Current(); got != want || len(changes) != 1 || changes[0] != want {
		t.Fatalf("after change: %v, changes %v", got, changes)
	}

	rewrite(t, path, map[string]any{"llm": map[string]any{"baseUrl": "x"}}, base.Add(time.Second))
	for range 3 {
		if got := source.Current(); got != want {
			t.Fatalf("broken file replaced the model: %v", got)
		}
	}
	if reports != 1 || len(changes) != 1 {
		t.Errorf("broken file: %d reports (want 1), changes %v", reports, changes)
	}

	rewrite(t, path, llmAPI("http://c:11434", nil, "qwen3:4b-instruct"), base.Add(2*time.Second))
	if got := source.Current(); got.BaseURL != "http://c:11434" || len(changes) != 2 {
		t.Errorf("fixed file: %v, changes %v", got, changes)
	}
}

func TestChatUsesTheNewModelFileWithoutRestart(t *testing.T) {
	first := newFakeLLM(t, okStream("một"))
	second := newFakeLLM(t, okStream("hai"))
	app := buildApp(t, map[string]any{"featureLevel": map[string]any{"TECHNICIAN": "MVP", "CUSTOMER": "MVP"}}, first, nil)
	message := map[string]any{"messages": []any{map[string]any{"role": "user", "content": "chào"}}}

	if response := app.chat(customerToken, message, nil); response.Code != 200 || len(first.Calls()) != 1 {
		t.Fatalf("first model: %d, %d calls", response.Code, len(first.Calls()))
	}
	rewrite(t, app.llmFile, llmAPI(second.URL, nil, "qwen2.5:7b-instruct-q4_K_M"), time.Now().Add(time.Hour))
	response := app.chat(customerToken, message, nil)
	if response.Code != 200 || len(first.Calls()) != 1 || len(second.Calls()) != 1 {
		t.Fatalf("after rewrite: %d, first %d calls, second %d calls", response.Code, len(first.Calls()), len(second.Calls()))
	}
	sent := second.Calls()[0]
	if sent.Body["model"] != "qwen2.5:7b-instruct-q4_K_M" || sent.Header.Get("Authorization") != "" {
		t.Errorf("sent model %v, auth %q", sent.Body["model"], sent.Header.Get("Authorization"))
	}
}
