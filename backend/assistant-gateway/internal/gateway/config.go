package gateway

import (
	"encoding/json"
	"fmt"
	"math"
	"os"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// FeatureLevel is OFF, MVP, GOAL_R (read tools) or GOAL (read and write tools).
type FeatureLevel string

const (
	LevelOff   FeatureLevel = "OFF"
	LevelMVP   FeatureLevel = "MVP"
	LevelGoalR FeatureLevel = "GOAL_R"
	LevelGoal  FeatureLevel = "GOAL"
)

// FeatureLevels lists every feature level.
var FeatureLevels = []FeatureLevel{LevelOff, LevelMVP, LevelGoalR, LevelGoal}

// LlmTarget is an Ollama endpoint and the model to ask for.
type LlmTarget struct {
	BaseURL string
	APIKey  string
	Model   string
}

// EmbedTarget is the embedding model for MVP-b retrieval (detailed-spec 4.3, 9.1).
type EmbedTarget struct {
	LlmTarget
	TimeoutMs int
}

// RagConfig: the role's KB goes into the prompt while it fits PromptBudgetTokens, otherwise it is retrieved (MVP-b).
type RagConfig struct {
	PromptBudgetTokens int
	ChunkTokens        int
	OverlapTokens      int
	TopK               int
	MinScore           float64
	// After the index failed to build (embedding model down), wait this long before trying again.
	RetryMs int
	// Texts per embedding request while building the index.
	EmbedBatch int
}

// RateLimitConfig: at most Requests chat turns per user within WindowMs (0 requests: no limit).
type RateLimitConfig struct {
	Requests int
	WindowMs int
}

// CacheStreamConfig controls simulated smooth NDJSON streaming when serving a cached reply.
type CacheStreamConfig struct {
	InitialDelayMs int
	ChunkDelayMs   int
	ChunkWords     int
	MaxChunkRunes  int
}

// CacheConfig controls the exact-match Redis response cache placed in front of RequestQueue.
type CacheConfig struct {
	Enabled        bool
	RedisAddr      string
	RedisPassword  string
	RedisDB        int
	KeyPrefix      string
	TTLSeconds     int
	CorrTTLSeconds int
	DialTimeoutMs  int
	IOTimeoutMs    int
	ResponseHeader string
	Stream         CacheStreamConfig
}

// APIConfig is the HTTP contract with the web page (frontend/test-assistant-web must use the same values).
type APIConfig struct {
	BasePath        string
	ContractVersion int
	Headers         APIHeaders
	// Value of the tools header that turns tools off for a turn.
	ToolsOffValue string
	// Longest conversation id / event correlation id kept (characters).
	MaxIDChars int
	EventTypes []string
	// Retry-After of a rate-limited turn and of a turn with no model available.
	RetryAfterRateLimitedSeconds int
	RetryAfterUnavailableSeconds int
	CorsMaxAgeSeconds            int
	CorsAllowMethods             []string
	CorsAllowHeaders             []string
	CorsExposeHeaders            []string
	// done_reason of the final line when the leak guard cuts a reply.
	GuardDoneReason string
}

// APIHeaders are the names of the Gateway's own HTTP headers.
type APIHeaders struct {
	CorrelationID  string
	ConversationID string
	FeatureLevel   string
	Tools          string
}

// AuthConfig: what the Gateway expects in Identity Service's access tokens.
type AuthConfig struct {
	TokenType   string
	AdminRoleID int
	// role_id of the token -> assistant role (detailed-spec P2); the web page has the same table (core/roles.ts).
	RoleByRoleID map[int]UserRole
}

// DataConfig is the layout of the interaction log and the dataset export (detailed-spec 7). Changing a file name or
// format here does not convert logs already written.
type DataConfig struct {
	Dir                string
	ConsentFile        string
	EmbeddingCacheFile string
	Streams            LogStreams
	// Go time layout of the `at` / `updatedAt` timestamps.
	TimestampLayout string
	UserRefChars    int
	KbVersionChars  int
	PurgeIntervalMs int
	MaxLogLineBytes int
	// Tag around tool results in tool messages (written by the web page's executor).
	ToolDataTag string
	Sessions    SessionLogConfig
	Masking     Masking
}

// SessionLogConfig controls per-user grouped conversation dataset files (data/conversations/conv_*.json).
type SessionLogConfig struct {
	Dir                string
	SchemaVersion      int
	MaxTurns           int
	GapMinutes         int
	UserRefPrefixChars int
}

// LogStreams are the names of the daily log files: <name>-YYYY-MM-DD.jsonl.
type LogStreams struct {
	Ops           string
	Events        string
	Conversations string
	LlmCalls      string
}

// Masking is how personal data is masked in the dataset export (detailed-spec 7.2).
type Masking struct {
	// Structured fields (e.g. in search_customers results) and their placeholder.
	Fields map[string]string
	// The field whose values are names, masked in free text too when at least MinNameChars long.
	NameField    string
	MinNameChars int
	Email        Replacement
	Serial       Replacement
	Address      Replacement
	// Numbers of exactly IMEIDigits digits.
	IMEIDigits int
	IMEIWith   string
	// Phone numbers: a prefix, then MinDigits..MaxDigits digits (each may follow a space, dot or dash).
	PhonePrefixes  []string
	PhoneMinDigits int
	PhoneMaxDigits int
	PhoneWith      string
}

// Replacement is a pattern and the placeholder that replaces its matches.
type Replacement struct {
	Pattern *regexp.Regexp
	With    string
}

// HealthOptions: periodic check of the main model while the assistant is in use (detailed-spec 9.4).
type HealthOptions struct {
	// Time between checks while users are active.
	IntervalMs int
	TimeoutMs  int
	// Checks run only if someone used the assistant this recently, so an idle Modal container can scale to zero.
	ActiveWindowMs int
	// After a failure, chat goes straight to the fallback model for this long (no first-byte timeout per turn).
	RetryAfterMs int
}

// Config is every setting of the Gateway.
type Config struct {
	Port          int
	JWTSecret     string
	LogHashSecret string
	// The chat model (endpoint, key, model name) lives in this file, outside git; see LlmSource.
	LlmAPIFile string
	// CPU model used when the GPU source fails; MVP only (detailed-spec 9.4.2).
	FallbackLLM        *LlmTarget
	Embed              EmbedTarget
	Rag                RagConfig
	FirstByteTimeoutMs int
	// How long the warm-up request may take to load the model (a Modal cold start included).
	WarmUpTimeoutMs int
	WarmupRoles     []UserRole
	SlowLlmWarnMs   int
	Health          HealthOptions
	NumCtx      int
	NumPredict  int
	Temperature float64
	// Tokens left free in numCtx for the error of the prompt size estimate when old turns are dropped (ADR-014).
	ContextMarginTokens int
	KeepAlive           string
	PromptVersion       string
	PromptsDir          string
	KBDir               string
	// The tool contract (contract/tools.json): what the model may call, owned by the Gateway.
	ToolsFile            string
	Data                 DataConfig
	FeatureLevel         map[UserRole]FeatureLevel
	RateLimit            RateLimitConfig
	Queue                QueueConfig
	Cache                CacheConfig
	API                  APIConfig
	Auth                 AuthConfig
	LeakGuardWindowWords int
	CorsOrigins          []string
	ConsentNoticeVersion string
	RetentionDays        int
	MaxMessages          int
	MaxMessageChars      int
	MaxBodyBytes         int
}

// ConfigFile is config.json of the working directory.
const ConfigFile = "config.json"

type schemaNode struct {
	key      string
	leaf     string // str | int | num | bool | json | list; empty for an object
	children []schemaNode
}

func leaves(kind string, keys ...string) []schemaNode {
	nodes := make([]schemaNode, len(keys))
	for i, key := range keys {
		nodes[i] = schemaNode{key: key, leaf: kind}
	}
	return nodes
}

// schema lists every setting of config.json; its env var is the path in UPPER_SNAKE_CASE (embed.baseUrl -> EMBED_BASE_URL).
var schema = slices.Concat(
	leaves("int", "port"),
	[]schemaNode{
		{key: "fallbackLlm", leaf: "json"},
		{key: "embed", children: slices.Concat(leaves("str", "baseUrl", "model"), leaves("int", "timeoutMs"))},
		{key: "rag", children: slices.Concat(leaves("int", "promptBudgetTokens", "chunkTokens", "overlapTokens", "topK"),
			leaves("num", "minScore"), leaves("int", "retryMs", "embedBatch"))},
		{key: "health", children: leaves("int", "intervalMs", "timeoutMs", "activeWindowMs", "retryAfterMs")},
	},
	leaves("int", "firstByteTimeoutMs", "warmUpTimeoutMs", "slowLlmWarnMs", "numCtx", "numPredict", "contextMarginTokens"),
	leaves("num", "temperature"),
	leaves("list", "warmupRoles"),
	leaves("str", "keepAlive"),
	leaves("str", "llmApiFile", "promptVersion", "promptsDir", "kbDir", "toolsFile", "dataDir"),
	[]schemaNode{{key: "featureLevel", children: leaves("str", "TECHNICIAN", "CUSTOMER")}},
	[]schemaNode{
		{key: "rateLimit", children: leaves("int", "requests", "windowMs")},
		{key: "queue", children: leaves("int", "concurrency", "maxCapacity", "maxPerUser", "resumeBelowPerUser", "maxWaitMs")},
		{key: "cache", children: slices.Concat(
			leaves("bool", "enabled"),
			leaves("str", "redisAddr", "keyPrefix", "responseHeader"),
			leaves("int", "redisDb", "ttlSeconds", "corrTtlSeconds", "dialTimeoutMs", "ioTimeoutMs"),
			[]schemaNode{{key: "stream", children: leaves("int", "initialDelayMs", "chunkDelayMs", "chunkWords", "maxChunkRunes")}},
		)},
		{key: "leakGuard", children: leaves("int", "windowWords")},
		{key: "api", children: slices.Concat(
			leaves("str", "basePath"), leaves("int", "contractVersion"),
			[]schemaNode{{key: "headers", children: leaves("str", "correlationId", "conversationId", "featureLevel", "tools")}},
			leaves("str", "toolsOffValue"), leaves("int", "maxIdChars"), leaves("list", "eventTypes"),
			[]schemaNode{{key: "retryAfterSeconds", children: leaves("int", "rateLimited", "unavailable")}},
			[]schemaNode{{key: "cors", children: slices.Concat(leaves("int", "maxAgeSeconds"),
				leaves("list", "allowMethods", "allowHeaders", "exposeHeaders"))}},
			leaves("str", "guardDoneReason"),
		)},
		{key: "auth", children: slices.Concat(leaves("str", "tokenType"), leaves("int", "adminRoleId"), leaves("json", "roleByRoleId"))},
		{key: "data", children: slices.Concat(
			leaves("str", "consentFile", "embeddingCacheFile"),
			[]schemaNode{{key: "streams", children: leaves("str", "ops", "events", "conversations", "llmCalls")}},
			leaves("str", "timestampLayout"), leaves("int", "userRefChars", "kbVersionChars", "purgeIntervalMs", "maxLogLineBytes"),
			leaves("str", "toolDataTag"),
			[]schemaNode{{key: "sessions", children: slices.Concat(
				leaves("str", "dir"),
				leaves("int", "schemaVersion", "maxTurns", "gapMinutes", "userRefPrefixChars"),
			)}},
			[]schemaNode{{key: "masking", children: slices.Concat(
				leaves("json", "fields"), leaves("str", "nameField"), leaves("int", "minNameChars"),
				[]schemaNode{
					{key: "email", children: leaves("str", "pattern", "replacement")},
					{key: "serial", children: leaves("str", "pattern", "replacement")},
					{key: "address", children: leaves("str", "pattern", "replacement")},
					{key: "imei", children: slices.Concat(leaves("int", "digits"), leaves("str", "replacement"))},
					{key: "phone", children: slices.Concat(leaves("list", "prefixes"), leaves("int", "minDigits", "maxDigits"),
						leaves("str", "replacement"))},
				},
			)}},
		)},
	},
	leaves("list", "corsOrigins"),
	leaves("str", "consentNoticeVersion"),
	leaves("int", "retentionDays", "maxMessages", "maxMessageChars", "maxBodyBytes"),
)

var topKeys = []string{
	"port", "fallbackLlm", "embed", "rag", "health", "firstByteTimeoutMs", "warmUpTimeoutMs", "warmupRoles", "slowLlmWarnMs", "numCtx", "numPredict", "temperature",
	"contextMarginTokens", "keepAlive", "llmApiFile", "promptVersion", "promptsDir", "kbDir", "toolsFile", "dataDir", "featureLevel", "rateLimit", "queue", "cache",
	"leakGuard", "api", "auth", "data", "corsOrigins", "consentNoticeVersion", "retentionDays", "maxMessages", "maxMessageChars", "maxBodyBytes",
}

var camelBoundary = regexp.MustCompile(`([a-z0-9])([A-Z])`)

// EnvName is the env var of a config path: embed.baseUrl -> EMBED_BASE_URL, featureLevel.CUSTOMER -> FEATURE_LEVEL_CUSTOMER.
func EnvName(path []string) string {
	parts := make([]string, len(path))
	for i, part := range path {
		parts[i] = camelBoundary.ReplaceAllString(part, "${1}_${2}")
	}
	return strings.ToUpper(strings.Join(parts, "_"))
}

type jsonObject = map[string]any

// applyEnv returns config.json with every set env var applied on top (env wins); a value env cannot parse is a problem.
func applyEnv(file any, env map[string]string, problems *[]string) any {
	root, ok := file.(jsonObject)
	if !ok {
		return file
	}
	var walk func(node jsonObject, nodes []schemaNode, path []string) jsonObject
	walk = func(node jsonObject, nodes []schemaNode, path []string) jsonObject {
		out := jsonObject{}
		for key, value := range node {
			out[key] = value
		}
		for _, n := range nodes {
			here := append(slices.Clone(path), n.key)
			name := EnvName(here)
			if n.children != nil {
				anySet := false
				for envKey := range env {
					if strings.HasPrefix(envKey, name+"_") {
						anySet = true
						break
					}
				}
				child, present := out[n.key]
				if object, isObject := child.(jsonObject); isObject {
					out[n.key] = walk(object, n.children, here)
				} else if !present && anySet {
					out[n.key] = walk(jsonObject{}, n.children, here)
				}
				continue
			}
			raw, set := env[name]
			if !set {
				continue
			}
			switch n.leaf {
			case "str":
				out[n.key] = raw
			case "int", "num":
				if number, err := strconv.ParseFloat(strings.TrimSpace(raw), 64); err == nil && strings.TrimSpace(raw) != "" {
					out[n.key] = number
				} else {
					out[n.key] = raw
				}
			case "bool":
				switch strings.ToLower(strings.TrimSpace(raw)) {
				case "true", "1":
					out[n.key] = true
				case "false", "0":
					out[n.key] = false
				default:
					out[n.key] = raw
				}
			case "list":
				items := []any{}
				for _, item := range strings.Split(raw, ",") {
					if item = strings.TrimSpace(item); item != "" {
						items = append(items, item)
					}
				}
				out[n.key] = items
			default:
				var parsed any
				if err := json.Unmarshal([]byte(raw), &parsed); err != nil {
					*problems = append(*problems, fmt.Sprintf("biến môi trường %s: không phải JSON hợp lệ", name))
				} else {
					out[n.key] = parsed
				}
			}
		}
		return out
	}
	return walk(root, schema, nil)
}

// reader reads config.json values and records every problem instead of stopping at the first one.
type reader struct {
	problems []string
	// Objects reported as missing: their keys are not reported again one by one.
	absent []string
}

func (r *reader) add(format string, args ...any) {
	r.problems = append(r.problems, fmt.Sprintf(format, args...))
}

func (r *reader) object(value any, present bool, path string, keys []string) jsonObject {
	object, ok := value.(jsonObject)
	if !ok {
		if !present {
			r.add(`%s: thiếu "%s"`, ConfigFile, path)
		} else {
			r.add(`%s: "%s" phải là object`, ConfigFile, path)
		}
		r.absent = append(r.absent, path)
		return jsonObject{}
	}
	var unknown []string
	for key := range object {
		if !slices.Contains(keys, key) {
			unknown = append(unknown, key)
		}
	}
	slices.Sort(unknown)
	for _, key := range unknown {
		prefix := ""
		if path != "" {
			prefix = path + "."
		}
		r.add(`%s: khóa lạ "%s%s"`, ConfigFile, prefix, key)
	}
	return object
}

func (r *reader) bad(path, what string, present bool) {
	for _, parent := range r.absent {
		if strings.HasPrefix(path, parent+".") {
			return
		}
	}
	if !present {
		r.add(`%s: thiếu "%s"`, ConfigFile, path)
	} else {
		r.add(`%s: "%s" phải là %s`, ConfigFile, path, what)
	}
}

func (r *reader) str(object jsonObject, key, prefix string) string {
	value, present := object[key]
	if text, ok := value.(string); ok && strings.TrimSpace(text) != "" {
		return strings.TrimSpace(text)
	}
	r.bad(prefix+key, "chuỗi không rỗng", present)
	return ""
}

func (r *reader) integer(object jsonObject, key, prefix string) int {
	value, present := object[key]
	if number, ok := value.(float64); ok && number == math.Trunc(number) && number >= 0 && !math.IsInf(number, 0) {
		return int(number)
	}
	r.bad(prefix+key, "số nguyên ≥ 0", present)
	return 0
}

func (r *reader) boolean(object jsonObject, key, prefix string) bool {
	value, present := object[key]
	if flag, ok := value.(bool); ok {
		return flag
	}
	r.bad(prefix+key, "boolean (true | false)", present)
	return false
}

func (r *reader) level(object jsonObject, role UserRole) FeatureLevel {
	value, present := object[string(role)]
	if text, ok := value.(string); ok && slices.Contains(FeatureLevels, FeatureLevel(text)) {
		return FeatureLevel(text)
	}
	names := make([]string, len(FeatureLevels))
	for i, level := range FeatureLevels {
		names[i] = string(level)
	}
	r.bad("featureLevel."+string(role), strings.Join(names, " | "), present)
	return LevelOff
}

func (r *reader) target(value any, present bool, path string) LlmTarget {
	object := r.object(value, present, path, []string{"baseUrl", "model"})
	return LlmTarget{
		BaseURL: strings.TrimRight(r.str(object, "baseUrl", path+"."), "/"),
		Model:   r.str(object, "model", path+"."),
	}
}

// section reads a nested object; path is its full dotted path.
func (r *reader) section(parent jsonObject, key, path string, keys []string) jsonObject {
	value, present := parent[key]
	for _, absent := range r.absent {
		if strings.HasPrefix(path, absent+".") {
			r.absent = append(r.absent, path)
			return jsonObject{}
		}
	}
	return r.object(value, present, path, keys)
}

// positive is an integer > 0.
func (r *reader) positive(object jsonObject, key, prefix string) int {
	value, present := object[key]
	if number, ok := value.(float64); ok && number == math.Trunc(number) && number > 0 && !math.IsInf(number, 0) {
		return int(number)
	}
	r.bad(prefix+key, "số nguyên > 0", present)
	return 0
}

// strList is a non-empty array of non-empty strings.
func (r *reader) strList(object jsonObject, key, prefix string) []string {
	value, present := object[key]
	list, ok := value.([]any)
	out := []string{}
	for _, item := range list {
		text, isString := item.(string)
		if !isString || strings.TrimSpace(text) == "" {
			ok = false
			break
		}
		out = append(out, strings.TrimSpace(text))
	}
	if !ok || len(out) == 0 {
		r.bad(prefix+key, "mảng chuỗi không rỗng", present)
		return nil
	}
	return out
}

// strMap is a non-empty object of non-empty strings.
func (r *reader) strMap(object jsonObject, key, prefix string) map[string]string {
	value, present := object[key]
	entries, ok := value.(jsonObject)
	out := map[string]string{}
	for name, item := range entries {
		text, isString := item.(string)
		if !isString || strings.TrimSpace(text) == "" || strings.TrimSpace(name) == "" {
			ok = false
			break
		}
		out[name] = strings.TrimSpace(text)
	}
	if !ok || len(out) == 0 {
		r.bad(prefix+key, "object chuỗi không rỗng", present)
		return nil
	}
	return out
}

// replacement reads { "pattern": regexp, "replacement": string }.
func (r *reader) replacement(parent jsonObject, key, path string) Replacement {
	object := r.section(parent, key, path, []string{"pattern", "replacement"})
	out := Replacement{With: r.str(object, "replacement", path+".")}
	if text := r.str(object, "pattern", path+"."); text != "" {
		pattern, err := regexp.Compile(text)
		if err != nil {
			r.add(`%s: "%s.pattern" không phải biểu thức chính quy hợp lệ: %v`, ConfigFile, path, err)
		}
		out.Pattern = pattern
	}
	return out
}

func (r *reader) data(root jsonObject) DataConfig {
	data := r.section(root, "data", "data", []string{"consentFile", "embeddingCacheFile", "streams", "timestampLayout", "userRefChars",
		"kbVersionChars", "purgeIntervalMs", "maxLogLineBytes", "toolDataTag", "sessions", "masking"})
	streams := r.section(data, "streams", "data.streams", []string{"ops", "events", "conversations", "llmCalls"})
	sessions := r.section(data, "sessions", "data.sessions", []string{"dir", "schemaVersion", "maxTurns", "gapMinutes", "userRefPrefixChars"})
	masking := r.section(data, "masking", "data.masking", []string{"fields", "nameField", "minNameChars", "email", "serial", "address", "imei", "phone"})
	imei := r.section(masking, "imei", "data.masking.imei", []string{"digits", "replacement"})
	phone := r.section(masking, "phone", "data.masking.phone", []string{"prefixes", "minDigits", "maxDigits", "replacement"})
	out := DataConfig{
		Dir:                r.str(root, "dataDir", ""),
		ConsentFile:        r.str(data, "consentFile", "data."),
		EmbeddingCacheFile: r.str(data, "embeddingCacheFile", "data."),
		Streams: LogStreams{
			Ops: r.str(streams, "ops", "data.streams."), Events: r.str(streams, "events", "data.streams."),
			Conversations: r.str(streams, "conversations", "data.streams."), LlmCalls: r.str(streams, "llmCalls", "data.streams."),
		},
		TimestampLayout: r.str(data, "timestampLayout", "data."),
		UserRefChars:    r.positive(data, "userRefChars", "data."),
		KbVersionChars:  r.positive(data, "kbVersionChars", "data."),
		PurgeIntervalMs: r.positive(data, "purgeIntervalMs", "data."),
		MaxLogLineBytes: r.positive(data, "maxLogLineBytes", "data."),
		ToolDataTag:     r.str(data, "toolDataTag", "data."),
		Sessions: SessionLogConfig{
			Dir:                r.str(sessions, "dir", "data.sessions."),
			SchemaVersion:      r.positive(sessions, "schemaVersion", "data.sessions."),
			MaxTurns:           r.positive(sessions, "maxTurns", "data.sessions."),
			GapMinutes:         r.positive(sessions, "gapMinutes", "data.sessions."),
			UserRefPrefixChars: r.positive(sessions, "userRefPrefixChars", "data.sessions."),
		},
		Masking: Masking{
			Fields:         r.strMap(masking, "fields", "data.masking."),
			NameField:      r.str(masking, "nameField", "data.masking."),
			MinNameChars:   r.positive(masking, "minNameChars", "data.masking."),
			Email:          r.replacement(masking, "email", "data.masking.email"),
			Serial:         r.replacement(masking, "serial", "data.masking.serial"),
			Address:        r.replacement(masking, "address", "data.masking.address"),
			IMEIDigits:     r.positive(imei, "digits", "data.masking.imei."),
			IMEIWith:       r.str(imei, "replacement", "data.masking.imei."),
			PhonePrefixes:  r.strList(phone, "prefixes", "data.masking.phone."),
			PhoneMinDigits: r.positive(phone, "minDigits", "data.masking.phone."),
			PhoneMaxDigits: r.positive(phone, "maxDigits", "data.masking.phone."),
			PhoneWith:      r.str(phone, "replacement", "data.masking.phone."),
		},
	}
	// Both are hex digests of SHA-256 (64 characters).
	for key, value := range map[string]int{"userRefChars": out.UserRefChars, "kbVersionChars": out.KbVersionChars} {
		if value > 64 {
			r.add(`%s: "data.%s" phải ≤ 64`, ConfigFile, key)
		}
	}
	if out.Masking.PhoneMinDigits > out.Masking.PhoneMaxDigits {
		r.add(`%s: "data.masking.phone.minDigits" phải ≤ "maxDigits"`, ConfigFile)
	}
	if _, ok := out.Masking.Fields[out.Masking.NameField]; out.Masking.Fields != nil && out.Masking.NameField != "" && !ok {
		r.add(`%s: "data.masking.nameField" phải là một khóa của "data.masking.fields"`, ConfigFile)
	}
	return out
}

func (r *reader) api(root jsonObject) APIConfig {
	api := r.section(root, "api", "api", []string{"basePath", "contractVersion", "headers", "toolsOffValue", "maxIdChars", "eventTypes",
		"retryAfterSeconds", "cors", "guardDoneReason"})
	headers := r.section(api, "headers", "api.headers", []string{"correlationId", "conversationId", "featureLevel", "tools"})
	retry := r.section(api, "retryAfterSeconds", "api.retryAfterSeconds", []string{"rateLimited", "unavailable"})
	cors := r.section(api, "cors", "api.cors", []string{"maxAgeSeconds", "allowMethods", "allowHeaders", "exposeHeaders"})
	out := APIConfig{
		BasePath:        strings.TrimRight(r.str(api, "basePath", "api."), "/"),
		ContractVersion: r.positive(api, "contractVersion", "api."),
		Headers: APIHeaders{
			CorrelationID: r.str(headers, "correlationId", "api.headers."), ConversationID: r.str(headers, "conversationId", "api.headers."),
			FeatureLevel: r.str(headers, "featureLevel", "api.headers."), Tools: r.str(headers, "tools", "api.headers."),
		},
		ToolsOffValue:                r.str(api, "toolsOffValue", "api."),
		MaxIDChars:                   r.positive(api, "maxIdChars", "api."),
		EventTypes:                   r.strList(api, "eventTypes", "api."),
		RetryAfterRateLimitedSeconds: r.positive(retry, "rateLimited", "api.retryAfterSeconds."),
		RetryAfterUnavailableSeconds: r.positive(retry, "unavailable", "api.retryAfterSeconds."),
		CorsMaxAgeSeconds:            r.integer(cors, "maxAgeSeconds", "api.cors."),
		CorsAllowMethods:             r.strList(cors, "allowMethods", "api.cors."),
		CorsAllowHeaders:             r.strList(cors, "allowHeaders", "api.cors."),
		CorsExposeHeaders:            r.strList(cors, "exposeHeaders", "api.cors."),
		GuardDoneReason:              r.str(api, "guardDoneReason", "api."),
	}
	if out.BasePath != "" && !strings.HasPrefix(out.BasePath, "/") {
		r.add(`%s: "api.basePath" phải bắt đầu bằng /`, ConfigFile)
	}
	return out
}

func (r *reader) auth(root jsonObject) AuthConfig {
	auth := r.section(root, "auth", "auth", []string{"tokenType", "adminRoleId", "roleByRoleId"})
	out := AuthConfig{
		TokenType:    r.str(auth, "tokenType", "auth."),
		AdminRoleID:  r.integer(auth, "adminRoleId", "auth."),
		RoleByRoleID: map[int]UserRole{},
	}
	for id, role := range r.strMap(auth, "roleByRoleId", "auth.") {
		number, err := strconv.Atoi(id)
		if err != nil || !slices.Contains(Roles, UserRole(role)) {
			r.add(`%s: "auth.roleByRoleId" phải ánh xạ số role_id sang TECHNICIAN | CUSTOMER (sai: "%s": "%s")`, ConfigFile, id, role)
			continue
		}
		out.RoleByRoleID[number] = UserRole(role)
	}
	return out
}

func (r *reader) secret(env map[string]string, key string) string {
	value := strings.TrimSpace(env[key])
	if value == "" {
		r.add(".env: thiếu %s", key)
	}
	return value
}

func readJSONFile(path, label, missing string) (any, error) {
	text, err := os.ReadFile(path)
	if err != nil {
		return nil, newConfigError(missing)
	}
	var parsed any
	if err := json.Unmarshal(text, &parsed); err != nil {
		return nil, newConfigError(fmt.Sprintf("%s không phải JSON hợp lệ: %s", label, err))
	}
	return parsed, nil
}

// ReadConfigFile parses config.json of the working directory; a missing or broken file is a ConfigError.
func ReadConfigFile() (any, error) {
	return readJSONFile(ConfigFile, ConfigFile, fmt.Sprintf("không tìm thấy %s trong thư mục đang chạy", ConfigFile))
}

// parseLlmAPI reads the chat model file `{ "llm": { "baseUrl": string, "apiKey": string | null, "model": string } }`
// (label names it in messages); LLM_BASE_URL / LLM_API_KEY / LLM_MODEL override it when set. An empty variable (e.g.
// `LLM_API_KEY=` left in .env from the example) does not count as set.
func parseLlmAPI(label string, user any, env map[string]string) (LlmTarget, []string) {
	r := &reader{}
	target := r.llmAPI(label, user, env)
	return target, r.problems
}

func (r *reader) llmAPI(label string, user any, env map[string]string) LlmTarget {
	object, ok := user.(jsonObject)
	if !ok {
		r.add("%s phải là object", label)
		return LlmTarget{}
	}
	var unknown []string
	for key := range object {
		if key != "llm" {
			unknown = append(unknown, key)
		}
	}
	slices.Sort(unknown)
	for _, key := range unknown {
		r.add(`%s: khóa lạ "%s"`, label, key)
	}
	llmValue, llmPresent := object["llm"]
	llm, ok := llmValue.(jsonObject)
	if !ok {
		if !llmPresent {
			r.add(`%s: thiếu "llm"`, label)
		} else {
			r.add(`%s: "llm" phải là object`, label)
		}
		return LlmTarget{}
	}
	unknown = nil
	for key := range llm {
		if key != "baseUrl" && key != "apiKey" && key != "model" {
			unknown = append(unknown, key)
		}
	}
	slices.Sort(unknown)
	for _, key := range unknown {
		r.add(`%s: khóa lạ "llm.%s"`, label, key)
	}
	baseURL, baseURLPresent := llm["baseUrl"]
	if strings.TrimSpace(env["LLM_BASE_URL"]) != "" {
		baseURL, baseURLPresent = env["LLM_BASE_URL"], true
	}
	apiKey, apiKeyPresent := llm["apiKey"]
	if strings.TrimSpace(env["LLM_API_KEY"]) != "" {
		apiKey, apiKeyPresent = env["LLM_API_KEY"], true
	}
	model, modelPresent := llm["model"]
	if strings.TrimSpace(env["LLM_MODEL"]) != "" {
		model, modelPresent = env["LLM_MODEL"], true
	}
	text := func(key string, value any, present bool) string {
		valueText, isString := value.(string)
		if !isString || strings.TrimSpace(valueText) == "" {
			if !present {
				r.add(`%s: thiếu "llm.%s"`, label, key)
			} else {
				r.add(`%s: "llm.%s" phải là chuỗi không rỗng`, label, key)
			}
		}
		return strings.TrimSpace(valueText)
	}
	baseURLText := text("baseUrl", baseURL, baseURLPresent)
	modelText := text("model", model, modelPresent)
	apiKeyText, keyIsString := apiKey.(string)
	if apiKeyPresent && apiKey == nil {
		apiKeyText = ""
	} else if !keyIsString || strings.TrimSpace(apiKeyText) == "" {
		if !apiKeyPresent {
			r.add(`%s: thiếu "llm.apiKey" (chuỗi, hoặc null khi không cần khoá)`, label)
		} else {
			r.add(`%s: "llm.apiKey" phải là chuỗi không rỗng hoặc null`, label)
		}
	}
	return LlmTarget{BaseURL: strings.TrimRight(baseURLText, "/"), Model: modelText, APIKey: strings.TrimSpace(apiKeyText)}
}

// LoadConfig reads every setting. Non-secret settings come from config.json, and an env var overrides any of them when
// set (name: the key path in UPPER_SNAKE_CASE, e.g. FEATURE_LEVEL_TECHNICIAN). The chat model itself is in the file
// named by llmApiFile, read by LlmSource.
// Secrets come only from .env; EMBED_API_KEY is optional. Nothing has a default in code: a missing, wrong or unknown
// key, or a missing secret, ends in one ConfigError listing all problems.
func LoadConfig(env map[string]string, file any) (*Config, error) {
	r := &reader{}
	root := r.object(applyEnv(file, env, &r.problems), true, "", topKeys)
	get := func(object jsonObject, key string) (any, bool) {
		value, present := object[key]
		return value, present
	}

	embedValue, embedPresent := get(root, "embed")
	embedObject := r.object(embedValue, embedPresent, "embed", []string{"baseUrl", "model", "timeoutMs"})
	embed := EmbedTarget{LlmTarget: LlmTarget{
		BaseURL: strings.TrimRight(r.str(embedObject, "baseUrl", "embed."), "/"),
		Model:   r.str(embedObject, "model", "embed."),
	}}
	embed.TimeoutMs = r.integer(embedObject, "timeoutMs", "embed.")
	embed.APIKey = strings.TrimSpace(env["EMBED_API_KEY"])

	ragValue, ragPresent := get(root, "rag")
	rag := r.object(ragValue, ragPresent, "rag", []string{"promptBudgetTokens", "chunkTokens", "overlapTokens", "topK", "minScore", "retryMs", "embedBatch"})
	minScoreValue, minScorePresent := rag["minScore"]
	minScore, minScoreOK := minScoreValue.(float64)
	if !minScoreOK || minScore < 0 || minScore > 1 {
		if !minScorePresent {
			r.add(`%s: thiếu "rag.minScore"`, ConfigFile)
		} else {
			r.add(`%s: "rag.minScore" phải là số từ 0 tới 1`, ConfigFile)
		}
	}
	healthValue, healthPresent := get(root, "health")
	health := r.object(healthValue, healthPresent, "health", []string{"intervalMs", "timeoutMs", "activeWindowMs", "retryAfterMs"})

	fallbackValue, fallbackPresent := get(root, "fallbackLlm")
	if !fallbackPresent {
		r.add(`%s: thiếu "fallbackLlm" (object hoặc null)`, ConfigFile)
	}
	corsValue, corsPresent := get(root, "corsOrigins")
	corsList, corsIsList := corsValue.([]any)
	var cors []string
	corsOK := corsIsList && len(corsList) > 0
	for _, origin := range corsList {
		text, isString := origin.(string)
		if !isString {
			corsOK = false
			continue
		}
		if text = strings.TrimSpace(text); text != "" {
			cors = append(cors, text)
		}
	}
	if !corsOK {
		if !corsPresent {
			r.add(`%s: thiếu "corsOrigins"`, ConfigFile)
		} else {
			r.add(`%s: "corsOrigins" phải là mảng chuỗi`, ConfigFile)
		}
	}
	levelsValue, levelsPresent := get(root, "featureLevel")
	levels := r.object(levelsValue, levelsPresent, "featureLevel", []string{"TECHNICIAN", "CUSTOMER"})

	config := &Config{Port: r.integer(root, "port", "")}
	config.JWTSecret = r.secret(env, "JWT_SECRET")
	config.LogHashSecret = r.secret(env, "LOG_HASH_SECRET")
	config.LlmAPIFile = r.str(root, "llmApiFile", "")
	if fallbackValue != nil {
		target := r.target(fallbackValue, true, "fallbackLlm")
		config.FallbackLLM = &target
	}
	config.Embed = embed
	config.Rag = RagConfig{
		PromptBudgetTokens: r.integer(rag, "promptBudgetTokens", "rag."),
		ChunkTokens:        r.integer(rag, "chunkTokens", "rag."),
		OverlapTokens:      r.integer(rag, "overlapTokens", "rag."),
		TopK:               r.integer(rag, "topK", "rag."),
		MinScore:           minScore,
		RetryMs:            r.integer(rag, "retryMs", "rag."),
		EmbedBatch:         r.positive(rag, "embedBatch", "rag."),
	}
	config.FirstByteTimeoutMs = r.integer(root, "firstByteTimeoutMs", "")
	config.WarmUpTimeoutMs = r.integer(root, "warmUpTimeoutMs", "")
	for _, rawRole := range r.strList(root, "warmupRoles", "") {
		role := UserRole(rawRole)
		if !slices.Contains(Roles, role) {
			r.add(`%s: "warmupRoles" chỉ chấp nhận TECHNICIAN | CUSTOMER (sai: %q)`, ConfigFile, rawRole)
			continue
		}
		config.WarmupRoles = append(config.WarmupRoles, role)
	}
	config.SlowLlmWarnMs = r.integer(root, "slowLlmWarnMs", "")
	config.Health = HealthOptions{
		IntervalMs:     r.integer(health, "intervalMs", "health."),
		TimeoutMs:      r.integer(health, "timeoutMs", "health."),
		ActiveWindowMs: r.integer(health, "activeWindowMs", "health."),
		RetryAfterMs:   r.integer(health, "retryAfterMs", "health."),
	}
	config.NumCtx = r.integer(root, "numCtx", "")
	config.NumPredict = r.integer(root, "numPredict", "")
	tempValue, tempPresent := get(root, "temperature")
	tempFloat, tempOK := tempValue.(float64)
	if !tempOK || math.IsNaN(tempFloat) || math.IsInf(tempFloat, 0) || tempFloat < 0 || tempFloat > 2 {
		r.bad("temperature", "số thực trong [0, 2]", tempPresent)
	}
	config.Temperature = tempFloat
	config.ContextMarginTokens = r.integer(root, "contextMarginTokens", "")
	if config.NumPredict+config.ContextMarginTokens >= config.NumCtx && config.NumCtx > 0 {
		r.add(`%s: "numPredict" + "contextMarginTokens" phải nhỏ hơn "numCtx"`, ConfigFile)
	}
	config.KeepAlive = r.str(root, "keepAlive", "")
	config.PromptVersion = r.str(root, "promptVersion", "")
	config.PromptsDir = r.str(root, "promptsDir", "")
	config.KBDir = r.str(root, "kbDir", "")
	config.ToolsFile = r.str(root, "toolsFile", "")
	config.Data = r.data(root)
	config.FeatureLevel = map[UserRole]FeatureLevel{Technician: r.level(levels, Technician), Customer: r.level(levels, Customer)}
	rateLimit := r.section(root, "rateLimit", "rateLimit", []string{"requests", "windowMs"})
	config.RateLimit = RateLimitConfig{Requests: r.integer(rateLimit, "requests", "rateLimit."), WindowMs: r.positive(rateLimit, "windowMs", "rateLimit.")}
	queue := r.section(root, "queue", "queue", []string{"concurrency", "maxCapacity", "maxPerUser", "resumeBelowPerUser", "maxWaitMs"})
	config.Queue = QueueConfig{
		Concurrency:        r.positive(queue, "concurrency", "queue."),
		MaxCapacity:        r.positive(queue, "maxCapacity", "queue."),
		MaxPerUser:         r.positive(queue, "maxPerUser", "queue."),
		ResumeBelowPerUser: r.positive(queue, "resumeBelowPerUser", "queue."),
		MaxWaitMs:          r.positive(queue, "maxWaitMs", "queue."),
	}
	cacheObj := r.section(root, "cache", "cache", []string{"enabled", "redisAddr", "redisDb", "keyPrefix", "ttlSeconds", "corrTtlSeconds",
		"dialTimeoutMs", "ioTimeoutMs", "responseHeader", "stream"})
	cacheStream := r.section(cacheObj, "stream", "cache.stream", []string{"initialDelayMs", "chunkDelayMs", "chunkWords", "maxChunkRunes"})
	config.Cache = CacheConfig{
		Enabled:        r.boolean(cacheObj, "enabled", "cache."),
		RedisAddr:      r.str(cacheObj, "redisAddr", "cache."),
		RedisPassword:  strings.TrimSpace(env["REDIS_PASSWORD"]),
		RedisDB:        r.integer(cacheObj, "redisDb", "cache."),
		KeyPrefix:      r.str(cacheObj, "keyPrefix", "cache."),
		TTLSeconds:     r.positive(cacheObj, "ttlSeconds", "cache."),
		CorrTTLSeconds: r.positive(cacheObj, "corrTtlSeconds", "cache."),
		DialTimeoutMs:  r.positive(cacheObj, "dialTimeoutMs", "cache."),
		IOTimeoutMs:    r.positive(cacheObj, "ioTimeoutMs", "cache."),
		ResponseHeader: r.str(cacheObj, "responseHeader", "cache."),
		Stream: CacheStreamConfig{
			InitialDelayMs: r.integer(cacheStream, "initialDelayMs", "cache.stream."),
			ChunkDelayMs:   r.integer(cacheStream, "chunkDelayMs", "cache.stream."),
			ChunkWords:     r.positive(cacheStream, "chunkWords", "cache.stream."),
			MaxChunkRunes:  r.positive(cacheStream, "maxChunkRunes", "cache.stream."),
		},
	}
	config.API = r.api(root)
	config.Auth = r.auth(root)
	leakGuard := r.section(root, "leakGuard", "leakGuard", []string{"windowWords"})
	config.LeakGuardWindowWords = r.positive(leakGuard, "windowWords", "leakGuard.")
	config.CorsOrigins = cors
	config.ConsentNoticeVersion = r.str(root, "consentNoticeVersion", "")
	config.RetentionDays = r.integer(root, "retentionDays", "")
	config.MaxMessages = r.integer(root, "maxMessages", "")
	config.MaxMessageChars = r.integer(root, "maxMessageChars", "")
	config.MaxBodyBytes = r.integer(root, "maxBodyBytes", "")
	if len(r.problems) > 0 {
		return nil, &ConfigError{Problems: r.problems}
	}
	return config, nil
}

// LoadDataConfig reads only dataDir and the data section, for the data command (which needs no secrets).
func LoadDataConfig(env map[string]string, file any) (*DataConfig, error) {
	r := &reader{}
	root := r.object(applyEnv(file, env, &r.problems), true, "", topKeys)
	data := r.data(root)
	if len(r.problems) > 0 {
		return nil, &ConfigError{Problems: r.problems}
	}
	return &data, nil
}

// OriginAllowed uses the same pattern syntax as CORS_ALLOWED_ORIGINS of the API Gateway: `*` matches any run of
// characters.
func OriginAllowed(origin string, patterns []string) bool {
	for _, pattern := range patterns {
		parts := strings.Split(pattern, "*")
		for i, part := range parts {
			parts[i] = regexp.QuoteMeta(part)
		}
		if regexp.MustCompile("^" + strings.Join(parts, ".*") + "$").MatchString(origin) {
			return true
		}
	}
	return false
}
