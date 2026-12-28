package gateway

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log"
	"math"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// SessionFile is one grouped per-user conversation dataset file (at most data.sessions.maxTurns turns,
// each consecutive turn within data.sessions.gapMinutes of the previous turn).
type SessionFile struct {
	SchemaVersion  int           `json:"schema_version"`
	FileID         string        `json:"file_id"`
	UserRef        string        `json:"user_ref"`
	ConsentVersion string        `json:"consent_version"`
	PIIMasked      bool          `json:"pii_masked"`
	Split          *string       `json:"split"`
	Role           UserRole      `json:"role"`
	FeatureLevel   FeatureLevel  `json:"feature_level"`
	Model          string        `json:"model"`
	PromptVersion  string        `json:"prompt_version"`
	KBVersion      string        `json:"kb_version"`
	StartedAt      string        `json:"started_at"`
	LastTurnAt     string        `json:"last_turn_at"`
	TurnCount      int           `json:"turn_count"`
	SystemPrompt   string        `json:"system_prompt"`
	Tools          []OllamaTool  `json:"tools"`
	Turns          []SessionTurn `json:"turns"`
}

// SessionKBChunk stores a retrieved KB chunk with its text so a turn remains reproducible even if KB changes later.
type SessionKBChunk struct {
	ID      string  `json:"id"`
	Score   float64 `json:"score"`
	Content string  `json:"content"`
}

// SessionTurn is one complete user question -> assistant resolution pair (including any intermediate tool steps).
type SessionTurn struct {
	TurnIndex         int              `json:"turn_index"`
	Timestamp         string           `json:"timestamp"`
	CorrelationIDs    []string         `json:"correlation_ids"`
	ConversationID    string           `json:"conversation_id"`
	UserMessage       string           `json:"user_message"`
	UserMessageSHA256 string           `json:"user_message_sha256"`
	ToolsEnabled      bool             `json:"tools_enabled"`
	KBChunks          []SessionKBChunk `json:"kb_chunks"`
	Steps             []map[string]any `json:"steps"`
	Signals           SessionSignals   `json:"signals"`
	Metrics           SessionMetrics   `json:"metrics"`
	Labels            SessionLabels    `json:"labels"`
	Curation          SessionCuration  `json:"curation"`
}

// SessionSignals captures binary/categorical targets for leak-guard and tool-vs-no-tool classifiers.
type SessionSignals struct {
	LeakGuardTriggered bool     `json:"leak_guard_triggered"`
	DoneReason         string   `json:"done_reason"`
	UsedTool           bool     `json:"used_tool"`
	ToolNames          []string `json:"tool_names"`
	ToolCount          int      `json:"tool_count"`
	HadWriteTool       bool     `json:"had_write_tool"`
	Degraded           bool     `json:"degraded"`
}

// SessionMetrics captures numeric features for observability and noise-resistant (e.g. hyperbox) classifiers.
type SessionMetrics struct {
	LatencyMs     int64 `json:"latency_ms"`
	PromptTokens  int   `json:"prompt_tokens"`
	OutputTokens  int   `json:"output_tokens"`
	LLMCalls      int   `json:"llm_calls"`
	QuestionChars int   `json:"question_chars"`
	AnswerChars   int   `json:"answer_chars"`
}

// SessionLabels holds client quality signals (upvote/downvote, ConfirmCard outcomes, API status, follow-up timing).
type SessionLabels struct {
	LabelStatus     string   `json:"label_status"`
	Rating          *string  `json:"rating"`
	RatingAt        *string  `json:"rating_at"`
	Action          *string  `json:"action"`
	ActionTool      *string  `json:"action_tool"`
	ArgsEdited      bool     `json:"args_edited"`
	APIStatus       *int     `json:"api_status"`
	FollowUpSeconds *float64 `json:"follow_up_seconds"`
}

// SessionCuration holds fields filled during manual review or teacher-model re-generation.
type SessionCuration struct {
	ManualLabel      *string          `json:"manual_label"`
	RegeneratedSteps []map[string]any `json:"regenerated_steps"`
	RegeneratedBy    *string          `json:"regenerated_by"`
	IsBenchmark      bool             `json:"is_benchmark"`
	Notes            *string          `json:"notes"`
}

// SessionTurnInput is the data from one LLM call passed into InteractionStore.RecordSessionTurn.
type SessionTurnInput struct {
	UserRef            string
	ConsentVersion     string
	Role               UserRole
	FeatureLevel       FeatureLevel
	Model              string
	PromptVersion      string
	KBVersion          string
	SystemPrompt       string
	Tools              []OllamaTool
	ToolsEnabled       bool
	WriteToolNames     map[string]bool
	ConversationID     string
	CorrelationID      string
	SentMessages       []clientMessage
	Retrieved          []ScoredChunk
	Summary            ChatSummary
	LeakGuardTriggered bool
	Degraded           bool
	CacheHit           bool
	LatencyMs          int64
}

func sessionsDir(data DataConfig) string {
	return filepath.Join(data.Dir, data.Sessions.Dir)
}

func userRefPrefix(userRef string, n int) string {
	if n <= 0 || n >= len(userRef) {
		return userRef
	}
	return userRef[:n]
}

func sha256Hex(text string) string {
	sum := sha256.Sum256([]byte(strings.ToLower(strings.TrimSpace(text))))
	return hex.EncodeToString(sum[:])
}

func writeJSONAtomic(path string, value any) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	body, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return err
	}
	body = append(body, '\n')
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, body, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

func readSessionFile(path string) (*SessionFile, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var sf SessionFile
	if err := json.Unmarshal(raw, &sf); err != nil {
		return nil, err
	}
	return &sf, nil
}

// findUserSessionFiles returns existing session file paths for userRef, sorted newest first.
func findUserSessionFiles(data DataConfig, userRef string) []string {
	dir := sessionsDir(data)
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil
	}
	prefix := "_" + userRefPrefix(userRef, data.Sessions.UserRefPrefixChars) + "_"
	var paths []string
	for _, entry := range entries {
		name := entry.Name()
		if entry.IsDir() || !strings.HasSuffix(name, ".json") || !strings.Contains(name, prefix) {
			continue
		}
		paths = append(paths, filepath.Join(dir, name))
	}
	sort.Slice(paths, func(i, j int) bool { return paths[i] > paths[j] })
	return paths
}

// buildOpenAISteps turns the tail of client messages after the last user message plus the latest assistant reply
// into OpenAI/Qwen3-style steps with matched tool_call_id values.
func buildOpenAISteps(tail []clientMessage, reply ChatSummary) ([]map[string]any, []string) {
	steps := make([]map[string]any, 0, len(tail)+1)
	var toolNames []string
	var pendingIDs []string
	nextCallID := 1

	addAssistant := func(content string, rawCalls json.RawMessage) {
		entry := map[string]any{"role": "assistant", "content": content}
		if len(rawCalls) > 0 && string(rawCalls) != "null" {
			var parsed []struct {
				ID       string `json:"id"`
				Type     string `json:"type"`
				Function struct {
					Name      string `json:"name"`
					Arguments any    `json:"arguments"`
				} `json:"function"`
			}
			if json.Unmarshal(rawCalls, &parsed) == nil && len(parsed) > 0 {
				pendingIDs = pendingIDs[:0]
				formatted := make([]any, 0, len(parsed))
				for _, tc := range parsed {
					id := tc.ID
					if id == "" {
						id = "call_" + strconv.Itoa(nextCallID)
						nextCallID++
					}
					pendingIDs = append(pendingIDs, id)
					args := tc.Function.Arguments
					if s, ok := args.(string); ok {
						var obj any
						if json.Unmarshal([]byte(s), &obj) == nil {
							args = obj
						}
					}
					if args == nil {
						args = map[string]any{}
					}
					toolNames = append(toolNames, tc.Function.Name)
					formatted = append(formatted, map[string]any{
						"id":   id,
						"type": "function",
						"function": map[string]any{
							"name":      tc.Function.Name,
							"arguments": args,
						},
					})
				}
				entry["tool_calls"] = formatted
			}
		}
		steps = append(steps, entry)
	}

	for _, msg := range tail {
		switch msg.Role {
		case "assistant":
			addAssistant(msg.Content, msg.ToolCalls)
		case "tool":
			callID := ""
			if len(pendingIDs) > 0 {
				callID = pendingIDs[0]
				pendingIDs = pendingIDs[1:]
			} else {
				callID = "call_" + strconv.Itoa(nextCallID)
				nextCallID++
			}
			steps = append(steps, map[string]any{
				"role":         "tool",
				"tool_call_id": callID,
				"content":      msg.Content,
			})
		}
	}

	var replyCallsRaw json.RawMessage
	if len(reply.ToolCalls) > 0 {
		replyCallsRaw = Marshal(reply.ToolCalls)
	}
	addAssistant(reply.Content, replyCallsRaw)
	return steps, toolNames
}

// maskSessionMessages masks PII across the user message and all steps together (so names found in <tool_data>
// are also masked in user_message, assistant text, and tool call arguments), preserving tool_call id/type.
func maskSessionMessages(data DataConfig, userMsg string, steps []map[string]any) (string, []map[string]any) {
	combined := make([]map[string]any, 0, len(steps)+1)
	combined = append(combined, map[string]any{"role": "user", "content": userMsg})
	combined = append(combined, steps...)

	masked := MaskConversation(data, combined)
	maskedUser, _ := masked[0]["content"].(string)
	maskedSteps := masked[1:]

	// Restore id and type on tool_calls (MaskConversation strips to {function: ...}).
	for i := range maskedSteps {
		origCalls, okOrig := steps[i]["tool_calls"].([]any)
		newCalls, okNew := maskedSteps[i]["tool_calls"].([]any)
		if !okOrig || !okNew {
			continue
		}
		for j := 0; j < len(origCalls) && j < len(newCalls); j++ {
			oc, _ := origCalls[j].(map[string]any)
			nc, _ := newCalls[j].(map[string]any)
			if oc != nil && nc != nil {
				if id, ok := oc["id"]; ok {
					nc["id"] = id
				}
				if typ, ok := oc["type"]; ok {
					nc["type"] = typ
				}
			}
		}
	}
	return maskedUser, maskedSteps
}

// RecordSessionTurn appends or updates a grouped conversation dataset file under data/conversations/.
// Must only be called for users who granted consent.
func (s *InteractionStore) RecordSessionTurn(in SessionTurnInput) {
	lastUserIdx := -1
	for i := len(in.SentMessages) - 1; i >= 0; i-- {
		if in.SentMessages[i].Role == "user" {
			lastUserIdx = i
			break
		}
	}
	if lastUserIdx < 0 {
		return
	}

	rawUserMsg := in.SentMessages[lastUserIdx].Content
	tail := in.SentMessages[lastUserIdx+1:]
	isContinuation := len(tail) > 0

	rawSteps, toolNames := buildOpenAISteps(tail, in.Summary)
	maskedUserMsg, maskedSteps := maskSessionMessages(s.data, rawUserMsg, rawSteps)

	uniqueTools := []string{}
	hadWrite := false
	for _, name := range toolNames {
		if !slices.Contains(uniqueTools, name) {
			uniqueTools = append(uniqueTools, name)
		}
		if in.WriteToolNames[name] {
			hadWrite = true
		}
	}

	chunks := make([]SessionKBChunk, 0, len(in.Retrieved))
	for _, c := range in.Retrieved {
		chunks = append(chunks, SessionKBChunk{
			ID:      c.ID,
			Score:   math.Round(c.Score*1000) / 1000,
			Content: c.Text,
		})
	}

	promptTokens := 0
	if in.Summary.PromptTokens != nil {
		promptTokens = *in.Summary.PromptTokens
	}
	outputTokens := 0
	if in.Summary.OutputTokens != nil {
		outputTokens = *in.Summary.OutputTokens
	}

	finalAnswer := ""
	if len(maskedSteps) > 0 {
		finalAnswer, _ = maskedSteps[len(maskedSteps)-1]["content"].(string)
	}

	now := s.now()
	nowISO := now.Format(time.RFC3339Nano)
	gap := time.Duration(s.data.Sessions.GapMinutes) * time.Minute

	s.mu.Lock()
	defer s.mu.Unlock()

	var sf *SessionFile
	var path string
	if cached, ok := s.activeSessions[in.UserRef]; ok {
		if loaded, err := readSessionFile(cached); err == nil && loaded.UserRef == in.UserRef {
			sf, path = loaded, cached
		}
	}
	if sf == nil {
		for _, candidate := range findUserSessionFiles(s.data, in.UserRef) {
			if loaded, err := readSessionFile(candidate); err == nil && loaded.UserRef == in.UserRef {
				sf, path = loaded, candidate
				break
			}
		}
	}

	withinWindow := false
	sameHeader := false
	if sf != nil {
		if lastAt, err := time.Parse(time.RFC3339Nano, sf.LastTurnAt); err == nil {
			withinWindow = now.Sub(lastAt) <= gap
		}
		sameHeader = sf.Role == in.Role &&
			sf.FeatureLevel == in.FeatureLevel &&
			sf.Model == in.Model &&
			sf.PromptVersion == in.PromptVersion &&
			sf.KBVersion == in.KBVersion
	}

	// Merge multi-step tool continuation into the last turn of the active file.
	if sf != nil && withinWindow && sameHeader && isContinuation && len(sf.Turns) > 0 {
		last := &sf.Turns[len(sf.Turns)-1]
		lastEndedWithToolCalls := len(last.Steps) > 0 && last.Steps[len(last.Steps)-1]["tool_calls"] != nil
		if last.ConversationID == in.ConversationID && (last.UserMessage == maskedUserMsg || lastEndedWithToolCalls) {
			last.UserMessage = maskedUserMsg
			last.UserMessageSHA256 = sha256Hex(maskedUserMsg)
			last.Metrics.QuestionChars = utf8.RuneCountInString(maskedUserMsg)
			last.CorrelationIDs = append(last.CorrelationIDs, in.CorrelationID)
			last.Steps = maskedSteps
			if len(chunks) > 0 && len(last.KBChunks) == 0 {
				last.KBChunks = chunks
			}
			last.Signals.LeakGuardTriggered = last.Signals.LeakGuardTriggered || in.LeakGuardTriggered
			last.Signals.DoneReason = in.Summary.DoneReason
			last.Signals.UsedTool = len(toolNames) > 0
			last.Signals.ToolNames = uniqueTools
			last.Signals.ToolCount = len(toolNames)
			last.Signals.HadWriteTool = hadWrite
			last.Signals.Degraded = last.Signals.Degraded || in.Degraded
			last.Metrics.LatencyMs += in.LatencyMs
			last.Metrics.PromptTokens += promptTokens
			last.Metrics.OutputTokens += outputTokens
			last.Metrics.LLMCalls++
			last.Metrics.AnswerChars = utf8.RuneCountInString(finalAnswer)
			sf.LastTurnAt = nowISO
			if err := writeJSONAtomic(path, sf); err != nil {
				log.Printf("[store] cannot update session file %s: %v", path, err)
			}
			s.activeSessions[in.UserRef] = path
			return
		}
	}

	// Start a new session file if none exists, gap > gapMinutes, turn_count >= maxTurns, or header changed.
	if sf == nil || !withinWindow || !sameHeader || sf.TurnCount >= s.data.Sessions.MaxTurns {
		roleSlug := strings.ToLower(string(in.Role))
		prefix := userRefPrefix(in.UserRef, s.data.Sessions.UserRefPrefixChars)
		stamp := now.Format("2006-01-02_15-04-05")
		fileID := fmt.Sprintf("conv_%s_%s_%s", roleSlug, prefix, stamp)
		path = filepath.Join(sessionsDir(s.data), fileID+".json")
		// Avoid filename collision if two new sessions start within the same second.
		for suffix := 2; ; suffix++ {
			if _, err := os.Stat(path); os.IsNotExist(err) {
				break
			}
			fileID = fmt.Sprintf("conv_%s_%s_%s_%d", roleSlug, prefix, stamp, suffix)
			path = filepath.Join(sessionsDir(s.data), fileID+".json")
		}
		tools := in.Tools
		if tools == nil {
			tools = []OllamaTool{}
		}
		sf = &SessionFile{
			SchemaVersion:  s.data.Sessions.SchemaVersion,
			FileID:         fileID,
			UserRef:        in.UserRef,
			ConsentVersion: in.ConsentVersion,
			PIIMasked:      true,
			Split:          nil,
			Role:           in.Role,
			FeatureLevel:   in.FeatureLevel,
			Model:          in.Model,
			PromptVersion:  in.PromptVersion,
			KBVersion:      in.KBVersion,
			StartedAt:      nowISO,
			LastTurnAt:     nowISO,
			TurnCount:      0,
			SystemPrompt:   in.SystemPrompt,
			Tools:          tools,
			Turns:          []SessionTurn{},
		}
	}

	llmCalls := 1
	if in.CacheHit {
		llmCalls = 0
	}

	turn := SessionTurn{
		TurnIndex:         len(sf.Turns) + 1,
		Timestamp:         nowISO,
		CorrelationIDs:    []string{in.CorrelationID},
		ConversationID:    in.ConversationID,
		UserMessage:       maskedUserMsg,
		UserMessageSHA256: sha256Hex(maskedUserMsg),
		ToolsEnabled:      in.ToolsEnabled,
		KBChunks:          chunks,
		Steps:             maskedSteps,
		Signals: SessionSignals{
			LeakGuardTriggered: in.LeakGuardTriggered,
			DoneReason:         in.Summary.DoneReason,
			UsedTool:           len(toolNames) > 0,
			ToolNames:          uniqueTools,
			ToolCount:          len(toolNames),
			HadWriteTool:       hadWrite,
			Degraded:           in.Degraded,
		},
		Metrics: SessionMetrics{
			LatencyMs:     in.LatencyMs,
			PromptTokens:  promptTokens,
			OutputTokens:  outputTokens,
			LLMCalls:      llmCalls,
			QuestionChars: utf8.RuneCountInString(maskedUserMsg),
			AnswerChars:   utf8.RuneCountInString(finalAnswer),
		},
		Labels: SessionLabels{
			LabelStatus: "unlabeled",
		},
		Curation: SessionCuration{
			IsBenchmark: false,
		},
	}

	sf.Turns = append(sf.Turns, turn)
	sf.TurnCount = len(sf.Turns)
	sf.LastTurnAt = nowISO
	if err := writeJSONAtomic(path, sf); err != nil {
		log.Printf("[store] cannot write session file %s: %v", path, err)
		return
	}
	s.activeSessions[in.UserRef] = path
}

// ApplySessionEvent updates labels on the matching turn inside the user's conversation session file.
func (s *InteractionStore) ApplySessionEvent(userRef string, event map[string]any) {
	corrID, _ := event["correlation_id"].(string)
	if corrID == "" || userRef == "" {
		return
	}
	nowISO := s.now().Format(time.RFC3339Nano)

	s.mu.Lock()
	defer s.mu.Unlock()

	candidates := []string{}
	if cached, ok := s.activeSessions[userRef]; ok {
		candidates = append(candidates, cached)
	}
	for _, p := range findUserSessionFiles(s.data, userRef) {
		if !slices.Contains(candidates, p) {
			candidates = append(candidates, p)
		}
	}

	for _, path := range candidates {
		sf, err := readSessionFile(path)
		if err != nil || sf.UserRef != userRef {
			continue
		}
		for i := len(sf.Turns) - 1; i >= 0; i-- {
			if !slices.Contains(sf.Turns[i].CorrelationIDs, corrID) {
				continue
			}
			labels := &sf.Turns[i].Labels
			kind, _ := event["type"].(string)
			switch kind {
			case "rating":
				if rating, _ := event["rating"].(string); rating == "up" || rating == "down" {
					r := rating
					t := nowISO
					labels.Rating = &r
					labels.RatingAt = &t
					labels.LabelStatus = "labeled"
				}
			case "action":
				if outcome, _ := event["outcome"].(string); outcome != "" {
					o := outcome
					labels.Action = &o
					if tool, _ := event["tool"].(string); tool != "" {
						tl := tool
						labels.ActionTool = &tl
					}
					if outcome == "edited" {
						labels.ArgsEdited = true
					}
				}
			case "api_result":
				if status, ok := event["status"].(float64); ok {
					st := int(status)
					labels.APIStatus = &st
				}
			case "follow_up":
				if secs, ok := event["seconds_since_answer"].(float64); ok {
					v := secs
					labels.FollowUpSeconds = &v
				}
			}
			if err := writeJSONAtomic(path, sf); err != nil {
				log.Printf("[store] cannot update session event in %s: %v", path, err)
			}
			return
		}
	}
}

// ReadSessionFiles reads all grouped conversation files in data/conversations/, optionally filtered by date range
// [from, to] (YYYY-MM-DD, inclusive) against started_at.
func ReadSessionFiles(data DataConfig, from, to string) []*SessionFile {
	dir := sessionsDir(data)
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil
	}
	var names []string
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".json") {
			names = append(names, e.Name())
		}
	}
	sort.Strings(names)
	var out []*SessionFile
	for _, name := range names {
		sf, err := readSessionFile(filepath.Join(dir, name))
		if err != nil {
			continue
		}
		day := ""
		if len(sf.StartedAt) >= 10 {
			day = sf.StartedAt[:10]
		}
		if (from != "" && day < from) || (to != "" && day > to) {
			continue
		}
		out = append(out, sf)
	}
	return out
}

// ExportSessionTurns filters turns from SessionFiles by split mode:
// all | labeled | unlabeled | upvoted | downvoted | leak | tools | no-tools.
func ExportSessionTurns(files []*SessionFile, split string) []map[string]any {
	out := []map[string]any{}
	for _, sf := range files {
		for _, turn := range sf.Turns {
			if !matchesSessionSplit(turn, split) {
				continue
			}
			out = append(out, map[string]any{
				"schema_version":  sf.SchemaVersion,
				"file_id":         sf.FileID,
				"user_ref":        sf.UserRef,
				"consent_version": sf.ConsentVersion,
				"pii_masked":      sf.PIIMasked,
				"split":           sf.Split,
				"role":            sf.Role,
				"feature_level":   sf.FeatureLevel,
				"model":           sf.Model,
				"prompt_version":  sf.PromptVersion,
				"kb_version":      sf.KBVersion,
				"system_prompt":   sf.SystemPrompt,
				"tools":           sf.Tools,
				"turn":            turn,
			})
		}
	}
	return out
}

func matchesSessionSplit(t SessionTurn, split string) bool {
	switch split {
	case "", "all":
		return true
	case "labeled":
		return t.Labels.LabelStatus == "labeled"
	case "unlabeled":
		return t.Labels.LabelStatus == "unlabeled"
	case "upvoted":
		return t.Labels.Rating != nil && *t.Labels.Rating == "up"
	case "downvoted":
		return t.Labels.Rating != nil && *t.Labels.Rating == "down"
	case "leak":
		return t.Signals.LeakGuardTriggered
	case "tools":
		return t.Signals.UsedTool
	case "no-tools":
		return !t.Signals.UsedTool
	default:
		return false
	}
}
