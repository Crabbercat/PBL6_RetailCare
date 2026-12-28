package gateway

import (
	"errors"
	"fmt"
	"os"
	"strings"
	"unicode/utf8"
)

// ConfigError is configuration that is missing or wrong. Every problem is collected, so one run shows all of them.
type ConfigError struct {
	Problems []string
}

func (e *ConfigError) Error() string { return strings.Join(e.Problems, "; ") }

func newConfigError(problems ...string) *ConfigError { return &ConfigError{Problems: problems} }

// FormatConfigError draws a boxed, red message: short, and impossible to miss among other logs.
func FormatConfigError(title string, problems []string, hint string, color bool) string {
	lines := []string{"✖  " + title, ""}
	for _, problem := range problems {
		lines = append(lines, "   • "+problem)
	}
	lines = append(lines, "", "   "+hint)
	inner := 0
	for _, line := range lines {
		inner = max(inner, utf8.RuneCountInString(line))
	}
	inner += 2
	var box strings.Builder
	box.WriteString("┏" + strings.Repeat("━", inner) + "┓\n")
	for _, line := range lines {
		box.WriteString("┃ " + line + strings.Repeat(" ", inner-utf8.RuneCountInString(line)-1) + "┃\n")
	}
	box.WriteString("┗" + strings.Repeat("━", inner) + "┛")
	if color {
		return "\x1b[1;31m" + box.String() + "\x1b[0m"
	}
	return box.String()
}

// StderrIsTerminal reports whether stderr is a terminal (colors only there).
func StderrIsTerminal() bool {
	info, err := os.Stderr.Stat()
	return err == nil && info.Mode()&os.ModeCharDevice != 0
}

// ExitWithConfigError prints the box and stops the process: nothing runs on a guessed configuration.
func ExitWithConfigError(title string, err error, hint string) {
	problems := []string{err.Error()}
	var configErr *ConfigError
	if errors.As(err, &configErr) {
		problems = configErr.Problems
	}
	fmt.Fprintf(os.Stderr, "\n%s\n\n", FormatConfigError(title, problems, hint, StderrIsTerminal()))
	os.Exit(1)
}
