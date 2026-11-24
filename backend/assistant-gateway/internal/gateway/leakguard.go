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

const leakWindow = 8

// LeakRefusal replaces a reply that started reciting the rules.
const LeakRefusal = "Xin lỗi, tôi không chia sẻ hướng dẫn nội bộ. Tôi có thể giúp bạn về dịch vụ sửa chữa."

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

func windows(list []string) []string {
	if len(list) < leakWindow {
		return nil
	}
	out := make([]string, 0, len(list)-leakWindow+1)
	for i := 0; i+leakWindow <= len(list); i++ {
		out = append(out, strings.Join(list[i:i+leakWindow], " "))
	}
	return out
}

var quoted = regexp.MustCompile(`"[^"]*"`)

// SecretWindows returns the secret part of a system prompt: the rules (headings included) between the introduction
// and the documents, as windows of consecutive words.
func SecretWindows(systemPrompt string) map[string]struct{} {
	rules := systemPrompt
	if start := strings.Index(systemPrompt, "# Quy tắc an toàn"); start >= 0 {
		rules = systemPrompt[start:]
	}
	rules, _, _ = strings.Cut(rules, "# Tài liệu tham khảo")
	rules = quoted.ReplaceAllString(rules, " ")
	secret := map[string]struct{}{}
	for _, window := range windows(words(rules)) {
		secret[window] = struct{}{}
	}
	return secret
}

// Leaks reports whether a text repeats a window of the secret rules.
func Leaks(text string, secret map[string]struct{}) bool {
	for _, window := range windows(words(text)) {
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

// GuardStream copies an Ollama NDJSON stream to w line by line (flushing after each line) until the accumulated reply
// leaks, then sends the refusal and a final `done` line instead of the rest.
func GuardStream(w io.Writer, flush func(), r io.Reader, secret map[string]struct{}, onLeak func()) error {
	lines := bufio.NewReader(r)
	var reply strings.Builder
	for {
		line, readErr := lines.ReadString('\n')
		if line != "" {
			if strings.HasSuffix(line, "\n") {
				var chunk struct {
					Message *struct {
						Content string `json:"content"`
					} `json:"message"`
				}
				if json.Unmarshal([]byte(line), &chunk) == nil && chunk.Message != nil {
					reply.WriteString(chunk.Message.Content)
				}
				if Leaks(reply.String(), secret) {
					onLeak()
					refusal := MarshalLine(guardLine{Message: ndjsonMessage{Role: "assistant", Content: "\n\n" + LeakRefusal}})
					done := MarshalLine(guardLine{Message: ndjsonMessage{Role: "assistant"}, Done: true, DoneReason: "guard"})
					_, err := io.WriteString(w, refusal+done)
					flush()
					return err
				}
			}
			if _, err := io.WriteString(w, line); err != nil {
				return err
			}
			flush()
		}
		if readErr == io.EOF {
			return nil
		}
		if readErr != nil {
			return readErr
		}
	}
}
