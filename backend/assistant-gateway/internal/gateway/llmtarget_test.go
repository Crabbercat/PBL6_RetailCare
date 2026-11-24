package gateway

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// The setup scripts of chatbot-api-deploy write the user config through scripts/llm-target.mjs (Node); the Gateway
// must accept exactly what it writes.
func TestGatewayAcceptsWhatLlmTargetWrites(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node not installed")
	}
	for _, tc := range []struct{ url, key, wantKey string }{
		{"https://x.modal.run/v1/", "sk-1", "sk-1"},
		{"http://localhost:11434", "", ""},
	} {
		home := t.TempDir()
		command := exec.Command(node, filepath.Join(dataRoot, "scripts", "llm-target.mjs"), "set", tc.url)
		command.Env = append(os.Environ(), "HOME="+home, "USERPROFILE="+home, "LLM_API_KEY="+tc.key)
		if out, err := command.CombinedOutput(); err != nil {
			t.Fatalf("llm-target: %v\n%s", err, out)
		}
		text, err := os.ReadFile(filepath.Join(home, ".config", "retail-care", "assistant-gateway", "config.json"))
		if err != nil {
			t.Fatal(err)
		}
		var user any
		if err := json.Unmarshal(text, &user); err != nil {
			t.Fatal(err)
		}
		config, err := LoadConfig(secrets, fileConfig(t), user)
		if err != nil {
			t.Fatalf("Gateway rejects %s: %v", text, err)
		}
		if config.LLM.BaseURL != strings.TrimSuffix(strings.TrimSuffix(tc.url, "/"), "/v1") || config.LLM.APIKey != tc.wantKey {
			t.Errorf("loaded %+v from %s", config.LLM, text)
		}
	}
}
