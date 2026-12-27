package gateway

import (
	"fmt"
	"log"
	"os"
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
