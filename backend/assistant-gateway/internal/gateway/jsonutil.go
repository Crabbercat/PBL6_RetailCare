package gateway

import (
	"bytes"
	"encoding/json"
	"strings"
)

// Marshal encodes JSON like JSON.stringify: no HTML escaping, so `<tool_data>` stays readable in logs and requests.
func Marshal(value any) []byte {
	var buffer bytes.Buffer
	encoder := json.NewEncoder(&buffer)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(value); err != nil {
		panic(err) // only values built in code are encoded
	}
	return bytes.TrimSuffix(buffer.Bytes(), []byte("\n"))
}

// MarshalLine is one NDJSON / JSONL line.
func MarshalLine(value any) string { return string(Marshal(value)) + "\n" }

// truncate keeps at most n UTF-16 code units, like String.prototype.slice(0, n).
func truncate(text string, n int) string {
	if textLength(text) <= n {
		return text
	}
	var out strings.Builder
	units := 0
	for _, r := range text {
		size := 1
		if r > 0xFFFF {
			size = 2
		}
		if units+size > n {
			break
		}
		units += size
		out.WriteRune(r)
	}
	return out.String()
}
