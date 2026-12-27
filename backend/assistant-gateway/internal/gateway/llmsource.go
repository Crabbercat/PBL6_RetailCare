package gateway

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// LlmSource is the chat model of the llmApiFile (llm-api/config.json), kept in memory. scripts/connect-llm.sh may
// replace the file while the Gateway runs: before each use the file's modification time and size are compared (one
// stat, no read), and only a change makes it read the file again. A valid new file applies from the next request; an
// invalid one is reported and the previous model stays in use.
type LlmSource struct {
	path string
	env  map[string]string
	// OnChange runs after a new model was loaded (set before serving).
	OnChange func(LlmTarget)
	// Reported writes the box of a rejected file (stderr in production).
	Reported func(problems []string)

	mu      sync.Mutex
	modTime time.Time
	size    int64
	current LlmTarget
}

// OpenLlmSource reads the file once; at startup a missing or invalid file is a ConfigError.
func OpenLlmSource(path string, env map[string]string) (*LlmSource, error) {
	source := &LlmSource{path: path, env: env}
	info, err := os.Stat(path)
	if err != nil {
		return nil, newConfigError(source.missing())
	}
	target, problems := source.read()
	if len(problems) > 0 {
		return nil, &ConfigError{Problems: problems}
	}
	source.modTime, source.size, source.current = info.ModTime(), info.Size(), target
	return source, nil
}

func (s *LlmSource) missing() string {
	return fmt.Sprintf("không tìm thấy %s: chạy scripts/connect-llm.sh (Windows: scripts\\connect-llm.cmd)", s.path)
}

func (s *LlmSource) read() (LlmTarget, []string) {
	parsed, err := readJSONFile(s.path, s.path, s.missing())
	if err != nil {
		return LlmTarget{}, err.(*ConfigError).Problems
	}
	return parseLlmAPI(s.path, parsed, s.env)
}

// Current is the model to use now, re-read first if the file changed.
func (s *LlmSource) Current() LlmTarget {
	s.mu.Lock()
	defer s.mu.Unlock()
	info, err := os.Stat(s.path)
	if err != nil || (info.ModTime().Equal(s.modTime) && info.Size() == s.size) {
		// Unchanged, or briefly unreadable: keep what works.
		return s.current
	}
	// Remember this version either way, so a broken file is reported once, not on every request.
	s.modTime, s.size = info.ModTime(), info.Size()
	target, problems := s.read()
	if len(problems) > 0 {
		if s.Reported != nil {
			s.Reported(problems)
		}
		return s.current
	}
	if target != s.current {
		s.current = target
		log.Printf("[llm] %s changed: model %s at %s", s.path, target.Model, target.BaseURL)
		if s.OnChange != nil {
			s.OnChange(target)
		}
	}
	return s.current
}

// NormalizeLlmURL validates and normalizes a chat model API URL (strips trailing slashes and optional /v1 suffix).
func NormalizeLlmURL(raw string) (string, error) {
	trimmed := strings.TrimRight(strings.TrimSpace(raw), "/")
	trimmed = strings.TrimSuffix(trimmed, "/v1")
	parsed, err := url.Parse(trimmed)
	if err != nil || parsed.Host == "" || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		return "", fmt.Errorf("URL không hợp lệ (cần http:// hoặc https://): %q", raw)
	}
	return trimmed, nil
}

// CheckLlmTarget probes GET <baseUrl>/api/tags and verifies that the target model is available.
func CheckLlmTarget(ctx context.Context, client *http.Client, target LlmTarget) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, target.BaseURL+"/api/tags", nil)
	if err != nil {
		return fmt.Errorf("không tạo được yêu cầu kiểm tra: %w", err)
	}
	if target.APIKey != "" {
		req.Header.Set("Authorization", "Bearer "+target.APIKey)
	}
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("không kết nối được %s: %v", target.BaseURL, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusUnauthorized {
		return fmt.Errorf("API key sai (401)")
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("%s/api/tags trả mã %d", target.BaseURL, resp.StatusCode)
	}
	var payload struct {
		Models []struct {
			Name string `json:"name"`
		} `json:"models"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return fmt.Errorf("phản hồi /api/tags không hợp lệ: %v", err)
	}
	names := make([]string, 0, len(payload.Models))
	for _, m := range payload.Models {
		names = append(names, m.Name)
		if m.Name == target.Model || m.Name == target.Model+":latest" {
			return nil
		}
	}
	if len(names) == 0 {
		return fmt.Errorf("%s chưa có model %s (chưa có model nào)", target.BaseURL, target.Model)
	}
	return fmt.Errorf("%s chưa có model %s (đang có: %s)", target.BaseURL, target.Model, strings.Join(names, ", "))
}

// Update atomically writes llm-api/config.json (0600) and updates the in-memory target immediately.
func (s *LlmSource) Update(target LlmTarget) (LlmTarget, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	prev := s.current
	var apiKey any
	if target.APIKey != "" {
		apiKey = target.APIKey
	}
	content, err := json.MarshalIndent(map[string]any{
		"llm": map[string]any{
			"baseUrl": target.BaseURL,
			"apiKey":  apiKey,
			"model":   target.Model,
		},
	}, "", "  ")
	if err != nil {
		return prev, err
	}
	content = append(content, '\n')
	if err := os.MkdirAll(filepath.Dir(s.path), 0o755); err != nil {
		return prev, err
	}
	tmp := fmt.Sprintf("%s.%d.tmp", s.path, os.Getpid())
	if err := os.WriteFile(tmp, content, 0o600); err != nil {
		return prev, err
	}
	if err := os.Chmod(tmp, 0o600); err != nil {
		_ = os.Remove(tmp)
		return prev, err
	}
	if err := os.Rename(tmp, s.path); err != nil {
		_ = os.Remove(tmp)
		return prev, err
	}
	if info, err := os.Stat(s.path); err == nil {
		s.modTime, s.size = info.ModTime(), info.Size()
	}
	s.current = target
	if target != prev && s.OnChange != nil {
		s.OnChange(target)
	}
	return prev, nil
}
