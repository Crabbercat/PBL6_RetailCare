package gateway

// Turning the interaction log into a fine-tuning set (detailed-spec 7.2, 7.3): personal data masked, quality labels
// from the client events, and the "good sample" filter. Also deletion by user_ref and GPU usage for budgeting.

import (
	"bufio"
	"encoding/json"
	"io"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// ReadStream returns the daily JSONL records of a stream in data.Dir, optionally limited to [from, to] (YYYY-MM-DD,
// inclusive).
func ReadStream(data DataConfig, stream, from, to string) []map[string]any {
	dir := data.Dir
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil
	}
	pattern := regexp.MustCompile(`^` + regexp.QuoteMeta(stream) + `-(\d{4}-\d{2}-\d{2})\.jsonl$`)
	type file struct{ name, day string }
	var files []file
	for _, entry := range entries {
		match := pattern.FindStringSubmatch(entry.Name())
		if match == nil || (from != "" && match[1] < from) || (to != "" && match[1] > to) {
			continue
		}
		files = append(files, file{entry.Name(), match[1]})
	}
	sort.SliceStable(files, func(a, b int) bool { return files[a].day < files[b].day })
	var records []map[string]any
	for _, f := range files {
		handle, err := os.Open(filepath.Join(dir, f.name))
		if err != nil {
			continue
		}
		scanner := bufio.NewScanner(handle)
		scanner.Buffer(make([]byte, 0, min(1<<20, data.MaxLogLineBytes)), data.MaxLogLineBytes)
		for scanner.Scan() {
			var record map[string]any
			if strings.TrimSpace(scanner.Text()) != "" && json.Unmarshal(scanner.Bytes(), &record) == nil && record != nil {
				records = append(records, record)
			}
		}
		handle.Close()
	}
	return records
}

/* ---------- Personal data ---------- */

// The patterns, placeholders and phone rules are in config.json data.masking.

var digitRun = regexp.MustCompile(`\d+`)

func isDigit(b byte) bool { return b >= '0' && b <= '9' }

// maskIMEI replaces numbers of exactly IMEIDigits digits that are not part of a longer number (Go's regexp has no
// lookbehind).
func maskIMEI(text string, m Masking) string {
	return digitRun.ReplaceAllStringFunc(text, func(run string) string {
		if len(run) == m.IMEIDigits {
			return m.IMEIWith
		}
		return run
	})
}

// phoneAt matches a phone number at i: the first matching prefix (in config order), then MinDigits..MaxDigits digits
// each optionally preceded by a space, dot or dash, not followed by another digit. Returns the end of the match, or -1.
func phoneAt(text string, i int, m Masking) int {
	if i > 0 && isDigit(text[i-1]) {
		return -1
	}
	pos := -1
	for _, prefix := range m.PhonePrefixes {
		if strings.HasPrefix(text[i:], prefix) {
			pos = i + len(prefix)
			break
		}
	}
	if pos < 0 {
		return -1
	}
	var ends []int
	for len(ends) < m.PhoneMaxDigits && pos < len(text) {
		if isDigit(text[pos]) {
			pos++
		} else if r, size := utf8.DecodeRuneInString(text[pos:]); (unicode.IsSpace(r) || r == '.' || r == '-') && pos+size < len(text) && isDigit(text[pos+size]) {
			pos += size + 1
		} else {
			break
		}
		ends = append(ends, pos)
	}
	for k := len(ends); k >= m.PhoneMinDigits; k-- {
		if end := ends[k-1]; end >= len(text) || !isDigit(text[end]) {
			return end
		}
	}
	return -1
}

func maskPhones(text string, m Masking) string {
	var out strings.Builder
	for i := 0; i < len(text); {
		if end := phoneAt(text, i, m); end >= 0 {
			out.WriteString(m.PhoneWith)
			i = end
			continue
		}
		_, size := utf8.DecodeRuneInString(text[i:])
		out.WriteString(text[i : i+size])
		i += size
	}
	return out.String()
}

// MaskText masks contact data, IMEI/serial numbers, addresses and the given names in free text.
func MaskText(text string, names map[string]bool, m Masking) string {
	sorted := make([]string, 0, len(names))
	for name := range names {
		sorted = append(sorted, name)
	}
	sort.Slice(sorted, func(a, b int) bool {
		if len(sorted[a]) != len(sorted[b]) {
			return len(sorted[a]) > len(sorted[b])
		}
		return sorted[a] < sorted[b]
	})
	masked := text
	for _, name := range sorted {
		if utf8.RuneCountInString(strings.TrimSpace(name)) >= m.MinNameChars {
			masked = strings.ReplaceAll(masked, name, m.Fields[m.NameField])
		}
	}
	masked = m.Email.Pattern.ReplaceAllString(masked, m.Email.With)
	masked = m.Serial.Pattern.ReplaceAllString(masked, m.Serial.With)
	masked = maskIMEI(masked, m)
	masked = maskPhones(masked, m)
	return m.Address.Pattern.ReplaceAllString(masked, m.Address.With)
}

// maskValue masks structured contact fields (e.g. search_customers results) and collects the names it saw.
func maskValue(value any, names map[string]bool, m Masking) any {
	switch v := value.(type) {
	case []any:
		out := make([]any, len(v))
		for i, item := range v {
			out[i] = maskValue(item, names, m)
		}
		return out
	case map[string]any:
		out := make(map[string]any, len(v))
		for key, inner := range v {
			if tag, sensitive := m.Fields[key]; sensitive {
				if text, ok := inner.(string); ok && text != "" {
					if key == m.NameField || tag == m.Fields[m.NameField] {
						names[text] = true
					}
					out[key] = tag
					continue
				}
			}
			out[key] = maskValue(inner, names, m)
		}
		return out
	}
	return value
}

// toolDataPattern matches a <tag>\n...\n</tag> block (data.toolDataTag).
func toolDataPattern(tag string) *regexp.Regexp {
	quoted := regexp.QuoteMeta(tag)
	return regexp.MustCompile(`(?s)<` + quoted + `>\n(.*?)\n</` + quoted + `>`)
}

// orderedObject is a JSON object that keeps its key order, so masked tool data reads exactly like what the model saw.
type orderedObject struct {
	keys   []string
	values map[string]any
}

func decodeOrdered(decoder *json.Decoder) (any, error) {
	token, err := decoder.Token()
	if err != nil {
		return nil, err
	}
	switch token {
	case json.Delim('{'):
		object := orderedObject{values: map[string]any{}}
		for decoder.More() {
			keyToken, err := decoder.Token()
			if err != nil {
				return nil, err
			}
			key, _ := keyToken.(string)
			value, err := decodeOrdered(decoder)
			if err != nil {
				return nil, err
			}
			if _, seen := object.values[key]; !seen {
				object.keys = append(object.keys, key)
			}
			object.values[key] = value
		}
		_, err = decoder.Token()
		return object, err
	case json.Delim('['):
		list := []any{}
		for decoder.More() {
			value, err := decodeOrdered(decoder)
			if err != nil {
				return nil, err
			}
			list = append(list, value)
		}
		_, err = decoder.Token()
		return list, err
	}
	return token, nil
}

func encodeOrdered(out *strings.Builder, value any) {
	switch v := value.(type) {
	case orderedObject:
		out.WriteByte('{')
		for i, key := range v.keys {
			if i > 0 {
				out.WriteByte(',')
			}
			out.Write(Marshal(key))
			out.WriteByte(':')
			encodeOrdered(out, v.values[key])
		}
		out.WriteByte('}')
	case []any:
		out.WriteByte('[')
		for i, item := range v {
			if i > 0 {
				out.WriteByte(',')
			}
			encodeOrdered(out, item)
		}
		out.WriteByte(']')
	default:
		out.Write(Marshal(v))
	}
}

// maskOrdered is maskValue for tool data decoded with its key order.
func maskOrdered(value any, names map[string]bool, m Masking) any {
	switch v := value.(type) {
	case []any:
		out := make([]any, len(v))
		for i, item := range v {
			out[i] = maskOrdered(item, names, m)
		}
		return out
	case orderedObject:
		out := orderedObject{keys: v.keys, values: make(map[string]any, len(v.values))}
		for _, key := range v.keys {
			inner := v.values[key]
			if tag, sensitive := m.Fields[key]; sensitive {
				if text, ok := inner.(string); ok && text != "" {
					if key == m.NameField || tag == m.Fields[m.NameField] {
						names[text] = true
					}
					out.values[key] = tag
					continue
				}
			}
			out.values[key] = maskOrdered(inner, names, m)
		}
		return out
	}
	return value
}

// maskToolData masks the JSON inside <tool_data> blocks first, so names found there are masked everywhere else too.
func maskToolData(content string, names map[string]bool, data DataConfig) string {
	toolData := toolDataPattern(data.ToolDataTag)
	return toolData.ReplaceAllStringFunc(content, func(block string) string {
		decoder := json.NewDecoder(strings.NewReader(toolData.FindStringSubmatch(block)[1]))
		decoder.UseNumber()
		parsed, err := decodeOrdered(decoder)
		if err != nil {
			return block
		}
		if _, err := decoder.Token(); err != io.EOF {
			return block // trailing data: not one JSON value
		}
		var out strings.Builder
		encodeOrdered(&out, maskOrdered(parsed, names, data.Masking))
		return "<" + data.ToolDataTag + ">\n" + out.String() + "\n</" + data.ToolDataTag + ">"
	})
}

func maskArgs(args any, names map[string]bool, m Masking) any {
	switch v := args.(type) {
	case string:
		return MaskText(v, names, m)
	case []any:
		out := make([]any, len(v))
		for i, item := range v {
			out[i] = maskArgs(item, names, m)
		}
		return out
	case map[string]any:
		out := make(map[string]any, len(v))
		for key, inner := range v {
			out[key] = maskArgs(inner, names, m)
		}
		return out
	}
	return args
}

// MaskConversation masks personal data in every message, tool results first.
func MaskConversation(data DataConfig, messages []map[string]any) []map[string]any {
	m := data.Masking
	names := map[string]bool{}
	withTools := make([]map[string]any, len(messages))
	for i, message := range messages {
		copied := make(map[string]any, len(message))
		for key, value := range message {
			copied[key] = value
		}
		if content, ok := message["content"].(string); ok {
			copied["content"] = maskToolData(content, names, data)
		}
		withTools[i] = copied
	}
	for _, message := range withTools {
		if content, ok := message["content"].(string); ok {
			message["content"] = MaskText(content, names, m)
		}
		calls, ok := message["tool_calls"].([]any)
		if !ok {
			continue
		}
		masked := make([]any, len(calls))
		for i, raw := range calls {
			call, _ := raw.(map[string]any)
			function, _ := call["function"].(map[string]any)
			masked[i] = map[string]any{"function": map[string]any{
				"name": function["name"], "arguments": maskValue(maskArgs(function["arguments"], names, m), names, m),
			}}
		}
		message["tool_calls"] = masked
	}
	return withTools
}

/* ---------- Dataset ---------- */

// Labels are the quality signals of one LLM call.
type Labels struct {
	Rating          string   `json:"rating,omitempty"`
	Action          string   `json:"action,omitempty"`
	APIStatus       *float64 `json:"api_status,omitempty"`
	FollowUpSeconds *float64 `json:"follow_up_seconds,omitempty"`
}

// SampleMeta describes where a sample comes from.
type SampleMeta struct {
	CorrelationID string `json:"correlation_id"`
	Model         any    `json:"model,omitempty"`
	PromptVersion any    `json:"prompt_version,omitempty"`
	KbVersion     any    `json:"kb_version,omitempty"`
	Role          any    `json:"role,omitempty"`
	FeatureLevel  any    `json:"feature_level,omitempty"`
	Labels        Labels `json:"labels"`
	Good          bool   `json:"good"`
}

// Sample is one chat-template training example.
type Sample struct {
	Messages []map[string]any `json:"messages"`
	Tools    []any            `json:"tools"`
	Meta     SampleMeta       `json:"meta"`
}

type callLabels struct {
	labels    Labels
	argsAfter any
	hasArgs   bool
	tool      string
}

func labelsByCall(events []map[string]any) map[string]*callLabels {
	byCall := map[string]*callLabels{}
	for _, event := range events {
		id, ok := event["correlation_id"].(string)
		if !ok || id == "" {
			continue
		}
		entry := byCall[id]
		if entry == nil {
			entry = &callLabels{}
			byCall[id] = entry
		}
		kind, _ := event["type"].(string)
		if rating, _ := event["rating"].(string); kind == "rating" && (rating == "up" || rating == "down") {
			entry.labels.Rating = rating
		}
		if outcome, ok := event["outcome"].(string); kind == "action" && ok {
			entry.labels.Action = outcome
			entry.tool, _ = event["tool"].(string)
			if outcome == "edited" || outcome == "confirmed" {
				entry.argsAfter, entry.hasArgs = event["args_after"]
			}
		}
		if status, ok := event["status"].(float64); kind == "api_result" && ok {
			entry.labels.APIStatus = &status
		}
		if seconds, ok := event["seconds_since_answer"].(float64); kind == "follow_up" && ok {
			entry.labels.FollowUpSeconds = &seconds
		}
	}
	return byCall
}

// IsGood is the good-sample rule (detailed-spec 7.3): a thumbs-up, or a write that was confirmed and succeeded. A
// write whose arguments the user edited is good with the edited arguments as the answer. Thumbs-down,
// cancelled/expired cards and failed API calls are never good.
func IsGood(labels Labels) bool {
	if labels.Rating == "down" || labels.Action == "cancelled" || labels.Action == "expired" {
		return false
	}
	if labels.APIStatus != nil && (*labels.APIStatus < 200 || *labels.APIStatus >= 300) {
		return false
	}
	if labels.Rating == "up" {
		return true
	}
	return (labels.Action == "confirmed" || labels.Action == "edited") && labels.APIStatus != nil
}

// BuildDataset turns logged LLM calls and client events into samples; all=false keeps only good ones.
func BuildDataset(data DataConfig, calls, events []map[string]any, all bool) []Sample {
	labels := labelsByCall(events)
	samples := []Sample{}
	for _, call := range calls {
		id := ""
		if value, ok := call["correlation_id"]; ok && value != nil {
			id, _ = value.(string)
		}
		entry := labels[id]
		if entry == nil {
			entry = &callLabels{}
		}
		good := IsGood(entry.labels)
		if !good && !all {
			continue
		}
		response, _ := call["response"].(map[string]any)
		toolCalls, _ := response["tool_calls"].([]any)
		answerCalls := make([]any, len(toolCalls))
		for i, raw := range toolCalls {
			answerCalls[i] = raw
			function, _ := raw.(map[string]any)["function"].(map[string]any)
			if entry.labels.Action == "edited" && entry.hasArgs && function != nil && function["name"] == entry.tool {
				answerCalls[i] = map[string]any{"function": map[string]any{"name": function["name"], "arguments": entry.argsAfter}}
			}
		}
		content, _ := response["content"].(string)
		answer := map[string]any{"role": "assistant", "content": content}
		if len(answerCalls) > 0 {
			answer["tool_calls"] = answerCalls
		}
		var conversation []map[string]any
		if messages, ok := call["messages"].([]any); ok {
			for _, message := range messages {
				if object, ok := message.(map[string]any); ok {
					conversation = append(conversation, object)
				}
			}
		}
		tools, _ := call["tools"].([]any)
		if tools == nil {
			tools = []any{}
		}
		samples = append(samples, Sample{
			Messages: MaskConversation(data, append(conversation, answer)),
			Tools:    tools,
			Meta: SampleMeta{CorrelationID: id, Model: call["model"], PromptVersion: call["prompt_version"], KbVersion: call["kb_version"],
				Role: call["role"], FeatureLevel: call["feature_level"], Labels: entry.labels, Good: good},
		})
	}
	return samples
}

/* ---------- Deletion and usage ---------- */

// DeleteUser removes every log line and the consent record of one user (detailed-spec 7.2); returns the lines removed.
func DeleteUser(data DataConfig, userRef string) (int, error) {
	dir := data.Dir
	entries, err := os.ReadDir(dir)
	if err != nil {
		if os.IsNotExist(err) {
			return 0, nil
		}
		return 0, err
	}
	removed := 0
	for _, entry := range entries {
		if !strings.HasSuffix(entry.Name(), ".jsonl") {
			continue
		}
		path := filepath.Join(dir, entry.Name())
		text, err := os.ReadFile(path)
		if err != nil {
			return removed, err
		}
		var lines, kept []string
		for _, line := range strings.Split(string(text), "\n") {
			if strings.TrimSpace(line) == "" {
				continue
			}
			lines = append(lines, line)
			var record map[string]any
			if json.Unmarshal([]byte(line), &record) == nil && record["user_ref"] == userRef {
				continue
			}
			kept = append(kept, line)
		}
		if len(kept) != len(lines) {
			removed += len(lines) - len(kept)
			out := ""
			if len(kept) > 0 {
				out = strings.Join(kept, "\n") + "\n"
			}
			if err := os.WriteFile(path, []byte(out), 0o644); err != nil {
				return removed, err
			}
		}
	}
	for _, path := range findUserSessionFiles(data, userRef) {
		sf, err := readSessionFile(path)
		if err != nil || sf.UserRef != userRef {
			continue
		}
		if err := os.Remove(path); err != nil {
			return removed, err
		}
		removed += max(1, sf.TurnCount)
	}
	consentFile := filepath.Join(dir, data.ConsentFile)
	if text, err := os.ReadFile(consentFile); err == nil {
		var consent map[string]any
		if err := json.Unmarshal(text, &consent); err != nil {
			return removed, err
		}
		if _, found := consent[userRef]; found {
			delete(consent, userRef)
			data, _ := json.MarshalIndent(consent, "", "  ")
			if err := os.WriteFile(consentFile, data, 0o644); err != nil {
				return removed, err
			}
		}
	}
	return removed, nil
}

// DayUsage is the estimated GPU use of one day.
type DayUsage struct {
	Day          string `json:"day"`
	Calls        int    `json:"calls"`
	Degraded     int    `json:"degraded"`
	GPUSeconds   int64  `json:"gpu_seconds"`
	AvgLatencyMs int64  `json:"avg_latency_ms"`
}

// UsageByDay estimates GPU time per day (UTC) from the ops log (detailed-spec 9.4.2); `at` uses data.timestampLayout.
func UsageByDay(data DataConfig, ops []map[string]any) []DayUsage {
	type totals struct {
		calls, degraded int
		gpu, latency    float64
	}
	days := map[string]*totals{}
	for _, record := range ops {
		text, ok := record["at"].(string)
		at, err := time.Parse(data.TimestampLayout, text)
		if record["kind"] != "llm_call" || !ok || err != nil {
			continue
		}
		day := at.UTC().Format("2006-01-02")
		entry := days[day]
		if entry == nil {
			entry = &totals{}
			days[day] = entry
		}
		entry.calls++
		if record["degraded"] == true {
			entry.degraded++
		}
		if gpu, ok := record["gpu_ms"].(float64); ok {
			entry.gpu += gpu
		}
		if latency, ok := record["latency_ms"].(float64); ok {
			entry.latency += latency
		}
	}
	usage := []DayUsage{}
	for day, entry := range days {
		usage = append(usage, DayUsage{Day: day, Calls: entry.calls, Degraded: entry.degraded,
			GPUSeconds: int64(math.Round(entry.gpu / 1000)), AvgLatencyMs: int64(math.Round(entry.latency / float64(entry.calls)))})
	}
	sort.Slice(usage, func(a, b int) bool { return usage[a].Day < usage[b].Day })
	return usage
}
