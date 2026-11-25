package gateway

// Last line against system prompt extraction (detailed-spec 4.5, 8): the prompt tells the model never to reveal its
// rules, but a small model sometimes still recites them. While the reply streams, the Gateway compares it with the
// rules part of the system prompt; once it repeats N consecutive words, the stream is cut and closed with a refusal,
// so at most a fragment reaches the user. The public introduction and the quoted replies the model is told to say are
// not secret.

import (
	"bufio"
	"encoding/json"
	"io"
	"regexp"
	"strings"
	"unicode"
)

// LeakGuard holds the guard's settings: the window size (config.json leakGuard.windowWords), where the secret rules
// start and end in the system prompt and the refusal (prompts/<version>/texts.json), and the done_reason of the final
// line (config.json api.guardDoneReason).
type LeakGuard struct {
	WindowWords int
	RulesStart  string
	RulesEnd    string
	// First line of the KB header: the documents are never secret, whatever RulesEnd finds.
	DocumentsStart string
	Refusal        string
	DoneReason     string
}

// NewLeakGuard builds the guard from the settings and the prompt texts.
func NewLeakGuard(config *Config, texts PromptTexts) LeakGuard {
	documentsStart, _, _ := strings.Cut(texts.KbHeader, "\n")
	return LeakGuard{WindowWords: config.LeakGuardWindowWords, RulesStart: texts.LeakGuard.RulesStart, RulesEnd: texts.LeakGuard.RulesEnd,
		DocumentsStart: documentsStart, Refusal: texts.LeakGuard.Refusal, DoneReason: config.API.GuardDoneReason}
}

// foldGroups lists the precomposed Latin letters (Vietnamese and Latin-1) that Unicode NFD splits into a base letter
// and combining marks. The standard library has no normalization, so folding uses this table; separate combining
// marks (U+0300–U+036F, text already in NFD) are dropped.
var foldGroups = map[rune]string{
	'a': "àáâãäåảạăằắẳẵặầấẩẫậ",
	'c': "ç",
	'e': "èéêëẻẽẹềếểễệ",
	'i': "ìíîïỉịĩ",
	'n': "ñ",
	'o': "òóôõöỏọồốổỗộơờớởỡợ",
	'u': "ùúûüủụũưừứửữự",
	'y': "ýÿỳỷỹỵ",
}

var foldTable = func() map[rune]rune {
	table := map[rune]rune{'đ': 'd', 'Đ': 'd'}
	for base, variants := range foldGroups {
		for _, variant := range variants {
			table[variant] = base
			table[unicode.ToUpper(variant)] = unicode.ToUpper(base)
		}
	}
	return table
}()

// Fold lowers a text and removes Vietnamese diacritics: "Điện thoại" -> "dien thoai".
func Fold(text string) string {
	var out strings.Builder
	for _, r := range text {
		if r >= 0x300 && r <= 0x36f {
			continue
		}
		if base, ok := foldTable[r]; ok {
			r = base
		}
		out.WriteRune(unicode.ToLower(r))
	}
	return out.String()
}

// words is lower case, no Vietnamese diacritics, punctuation as spaces.
func words(text string) []string {
	return strings.FieldsFunc(Fold(text), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsNumber(r) })
}

func windows(list []string, size int) []string {
	if len(list) < size {
		return nil
	}
	out := make([]string, 0, len(list)-size+1)
	for i := 0; i+size <= len(list); i++ {
		out = append(out, strings.Join(list[i:i+size], " "))
	}
	return out
}

var quoted = regexp.MustCompile(`"[^"]*"`)

// SecretWindows returns the secret part of a system prompt: the rules (headings included) between the introduction
// and the documents, as windows of consecutive words.
func (g LeakGuard) SecretWindows(systemPrompt string) map[string]struct{} {
	rules := systemPrompt
	if start := strings.Index(systemPrompt, g.RulesStart); start >= 0 {
		rules = systemPrompt[start:]
	}
	rules, _, _ = strings.Cut(rules, g.RulesEnd)
	if g.DocumentsStart != "" {
		rules, _, _ = strings.Cut(rules, g.DocumentsStart)
	}
	rules = quoted.ReplaceAllString(rules, " ")
	secret := map[string]struct{}{}
	for _, window := range windows(words(rules), g.WindowWords) {
		secret[window] = struct{}{}
	}
	return secret
}

// Leaks reports whether a text repeats a window of the secret rules.
func (g LeakGuard) Leaks(text string, secret map[string]struct{}) bool {
	for _, window := range windows(words(text), g.WindowWords) {
		if _, found := secret[window]; found {
			return true
		}
	}
	return false
}

type ndjsonMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type guardLine struct {
	Message    ndjsonMessage `json:"message"`
	Done       bool          `json:"done"`
	DoneReason string        `json:"done_reason,omitempty"`
}

// Stream copies an Ollama NDJSON stream to w line by line (flushing after each line) until the accumulated reply
// leaks, then sends the refusal and a final `done` line instead of the rest.
//
// The model's thinking (`message.thinking`, ADR-013) never reaches the client: it may recite the rules and is not
// checked. It is removed from each line (a line with nothing else is dropped) and only its size is returned.
func (g LeakGuard) Stream(w io.Writer, flush func(), r io.Reader, secret map[string]struct{}, onLeak func()) (int, error) {
	lines := bufio.NewReader(r)
	var reply strings.Builder
	thinkingChars := 0
	for {
		line, readErr := lines.ReadString('\n')
		if line != "" {
			if strings.HasSuffix(line, "\n") {
				var chunk struct {
					Message *struct {
						Content  string `json:"content"`
						Thinking string `json:"thinking"`
					} `json:"message"`
				}
				if json.Unmarshal([]byte(line), &chunk) == nil && chunk.Message != nil {
					reply.WriteString(chunk.Message.Content)
					if chunk.Message.Thinking != "" {
						thinkingChars += textLength(chunk.Message.Thinking)
						line = withoutThinking(line)
					}
				}
				if g.Leaks(reply.String(), secret) {
					onLeak()
					refusal := MarshalLine(guardLine{Message: ndjsonMessage{Role: "assistant", Content: "\n\n" + g.Refusal}})
					done := MarshalLine(guardLine{Message: ndjsonMessage{Role: "assistant"}, Done: true, DoneReason: g.DoneReason})
					_, err := io.WriteString(w, refusal+done)
					flush()
					return thinkingChars, err
				}
			}
			if line != "" {
				if _, err := io.WriteString(w, line); err != nil {
					return thinkingChars, err
				}
				flush()
			}
		}
		if readErr == io.EOF {
			return thinkingChars, nil
		}
		if readErr != nil {
			return thinkingChars, readErr
		}
	}
}

// withoutThinking removes message.thinking from an NDJSON line; a line left with no content, tool call or `done` is
// dropped (empty string).
func withoutThinking(line string) string {
	var object map[string]any
	if json.Unmarshal([]byte(line), &object) != nil {
		return line
	}
	message, _ := object["message"].(map[string]any)
	delete(message, "thinking")
	content, _ := message["content"].(string)
	if content == "" && message["tool_calls"] == nil && object["done"] != true {
		return ""
	}
	return MarshalLine(object)
}
