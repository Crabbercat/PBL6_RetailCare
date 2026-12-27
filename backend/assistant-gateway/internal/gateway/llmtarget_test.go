package gateway

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// scripts/connect-llm.sh|cmd write llm-api/config.json through scripts/llm-target.mjs (Node); the Gateway must accept
// exactly what it writes (LLM_API_FILE points both at a temp file).
func TestGatewayAcceptsWhatLlmTargetWrites(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node not installed")
	}
	for _, tc := range []struct{ url, key, wantKey, model string }{
		{"https://x.modal.run/v1/", "sk-1", "sk-1", "qwen3:4b-instruct"},
		{"http://localhost:11434", "", "", "qwen2.5:7b-instruct-q4_K_M"},
	} {
		path := filepath.Join(t.TempDir(), "llm-api", "config.json")
		command := exec.Command(node, filepath.Join(dataRoot, "scripts", "llm-target.mjs"), "set", tc.url, tc.model)
		command.Env = append(os.Environ(), "LLM_API_FILE="+path, "LLM_API_KEY="+tc.key)
		if out, err := command.CombinedOutput(); err != nil {
			t.Fatalf("llm-target: %v\n%s", err, out)
		}
		text, _ := os.ReadFile(path)
		source, err := OpenLlmSource(path, secrets)
		if err != nil {
			t.Fatalf("Gateway rejects %s: %v", text, err)
		}
		got := source.Current()
		if got.BaseURL != strings.TrimSuffix(strings.TrimSuffix(tc.url, "/"), "/v1") || got.APIKey != tc.wantKey || got.Model != tc.model {
			t.Errorf("loaded %+v from %s", got, text)
		}
	}
}
