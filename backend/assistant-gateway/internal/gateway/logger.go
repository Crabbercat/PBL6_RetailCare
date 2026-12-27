package gateway

import (
	"io"
	"maps"
	"sync"
	"time"
)

// StdoutLogger writes one structured JSON object per line (for Promtail -> Loki -> Grafana).
// Never logs chat message content, PII, tokens, or API keys; a nil receiver is a no-op.
type StdoutLogger struct {
	mu     sync.Mutex
	out    io.Writer
	now    func() time.Time
	layout string
}

// NewStdoutLogger creates a JSON-lines logger writing to out.
func NewStdoutLogger(out io.Writer, now func() time.Time, layout string) *StdoutLogger {
	if out == nil {
		return nil
	}
	return &StdoutLogger{out: out, now: now, layout: layout}
}

// Emit writes a single structured log line to stdout.
func (l *StdoutLogger) Emit(level, event string, fields map[string]any) {
	if l == nil || l.out == nil {
		return
	}
	record := make(map[string]any, len(fields)+4)
	maps.Copy(record, fields)
	record["at"] = l.now().UTC().Format(l.layout)
	record["service"] = "assistant-gateway"
	record["level"] = level
	record["event"] = event
	line := append(Marshal(record), '\n')
	l.mu.Lock()
	defer l.mu.Unlock()
	_, _ = l.out.Write(line)
}
