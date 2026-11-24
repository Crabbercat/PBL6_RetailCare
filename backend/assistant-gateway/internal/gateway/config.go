package gateway

import (
	"encoding/json"
	"fmt"
	"math"
	"os"
	"path/filepath"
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

var featureLevels = []FeatureLevel{LevelOff, LevelMVP, LevelGoalR, LevelGoal}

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
	LLM           LlmTarget
	// CPU model used when the GPU source fails; MVP only (detailed-spec 9.4.2).
	FallbackLLM        *LlmTarget
	Embed              EmbedTarget
	Rag                RagConfig
	FirstByteTimeoutMs int
	// How long the warm-up request may take to load the model (a Modal cold start included).
	WarmUpTimeoutMs int
	Health          HealthOptions
	NumCtx          int
	NumPredict      int
	KeepAlive       string
	// Sent as Ollama `think`; null in config.json means it is not sent.
	Think         *bool
	PromptVersion string
	PromptsDir    string
	KBDir         string
	// The tool contract (contract/tools.json): what the model may call, owned by the Gateway.
	ToolsFile            string
	DataDir              string
	FeatureLevel         map[UserRole]FeatureLevel
	RateLimitPerMinute   int
	CorsOrigins          []string
	ConsentNoticeVersion string
	RetentionDays        int
	MaxMessages          int
	MaxMessageChars      int
	MaxBodyBytes         int
}

// ConfigFile is config.json of the working directory.
const ConfigFile = "config.json"

// UserConfigLabel names the user config in messages.
const UserConfigLabel = "~/.config/retail-care/assistant-gateway/config.json"

// UserConfigFile is the chat model endpoint of this machine, outside the repo: written by
// chatbot-api-deploy/<module>/setup.sh|cmd.
func UserConfigFile() (string, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(home, ".config", "retail-care", "assistant-gateway", "config.json"), nil
}

type schemaNode struct {
	key      string
	leaf     string // str | int | num | json | list; empty for an object
	children []schemaNode
}

func leaves(kind string, keys ...string) []schemaNode {
	nodes := make([]schemaNode, len(keys))
	for i, key := range keys {
		nodes[i] = schemaNode{key: key, leaf: kind}
	}
	return nodes
}

// schema lists every setting of config.json; its env var is the path in UPPER_SNAKE_CASE (llm.model -> LLM_MODEL).
var schema = slices.Concat(
	leaves("int", "port"),
	[]schemaNode{
		{key: "llm", children: leaves("str", "model")},
		{key: "fallbackLlm", leaf: "json"},
		{key: "embed", children: slices.Concat(leaves("str", "baseUrl", "model"), leaves("int", "timeoutMs"))},
		{key: "rag", children: slices.Concat(leaves("int", "promptBudgetTokens", "chunkTokens", "overlapTokens", "topK"),
			leaves("num", "minScore"), leaves("int", "retryMs"))},
		{key: "health", children: leaves("int", "intervalMs", "timeoutMs", "activeWindowMs", "retryAfterMs")},
	},
	leaves("int", "firstByteTimeoutMs", "warmUpTimeoutMs", "numCtx", "numPredict"),
	leaves("str", "keepAlive"),
	leaves("json", "think"),
	leaves("str", "promptVersion", "promptsDir", "kbDir", "toolsFile", "dataDir"),
	[]schemaNode{{key: "featureLevel", children: leaves("str", "TECHNICIAN", "CUSTOMER")}},
	leaves("int", "rateLimitPerMinute"),
	leaves("list", "corsOrigins"),
	leaves("str", "consentNoticeVersion"),
	leaves("int", "retentionDays", "maxMessages", "maxMessageChars", "maxBodyBytes"),
)

var topKeys = []string{
	"port", "llm", "fallbackLlm", "embed", "rag", "health", "firstByteTimeoutMs", "warmUpTimeoutMs", "numCtx", "numPredict",
	"keepAlive", "think", "promptVersion", "promptsDir", "kbDir", "toolsFile", "dataDir", "featureLevel", "rateLimitPerMinute",
	"corsOrigins", "consentNoticeVersion", "retentionDays", "maxMessages", "maxMessageChars", "maxBodyBytes",
}

var camelBoundary = regexp.MustCompile(`([a-z0-9])([A-Z])`)

// EnvName is the env var of a config path: llm.model -> LLM_MODEL, featureLevel.CUSTOMER -> FEATURE_LEVEL_CUSTOMER.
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

func (r *reader) level(object jsonObject, role UserRole) FeatureLevel {
	value, present := object[string(role)]
	if text, ok := value.(string); ok && slices.Contains(featureLevels, FeatureLevel(text)) {
		return FeatureLevel(text)
	}
	names := make([]string, len(featureLevels))
	for i, level := range featureLevels {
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

// ReadUserConfigFile parses ~/.config/retail-care/assistant-gateway/config.json; missing or broken is a ConfigError.
func ReadUserConfigFile() (any, error) {
	path, err := UserConfigFile()
	if err != nil {
		return nil, newConfigError(fmt.Sprintf("không xác định được thư mục home: %s", err))
	}
	return readJSONFile(path, UserConfigLabel,
		fmt.Sprintf("không tìm thấy %s: chạy chatbot-api-deploy/<local|colab|modal>/setup.sh (Windows: setup.cmd)", UserConfigLabel))
}

// userEndpoint reads `{ "llm": { "baseUrl": string, "apiKey": string | null } }`; LLM_BASE_URL / LLM_API_KEY override
// it when set. An empty variable (e.g. `LLM_API_KEY=` left in .env from the example) does not count as set.
func userEndpoint(user any, env map[string]string, r *reader) LlmTarget {
	object, ok := user.(jsonObject)
	if !ok {
		r.add("%s phải là object", UserConfigLabel)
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
		r.add(`%s: khóa lạ "%s"`, UserConfigLabel, key)
	}
	llmValue, llmPresent := object["llm"]
	llm, ok := llmValue.(jsonObject)
	if !ok {
		if !llmPresent {
			r.add(`%s: thiếu "llm"`, UserConfigLabel)
		} else {
			r.add(`%s: "llm" phải là object`, UserConfigLabel)
		}
		return LlmTarget{}
	}
	unknown = nil
	for key := range llm {
		if key != "baseUrl" && key != "apiKey" {
			unknown = append(unknown, key)
		}
	}
	slices.Sort(unknown)
	for _, key := range unknown {
		r.add(`%s: khóa lạ "llm.%s"`, UserConfigLabel, key)
	}
	baseURL, baseURLPresent := llm["baseUrl"]
	if strings.TrimSpace(env["LLM_BASE_URL"]) != "" {
		baseURL, baseURLPresent = env["LLM_BASE_URL"], true
	}
	apiKey, apiKeyPresent := llm["apiKey"]
	if strings.TrimSpace(env["LLM_API_KEY"]) != "" {
		apiKey, apiKeyPresent = env["LLM_API_KEY"], true
	}
	baseURLText, isString := baseURL.(string)
	if !isString || strings.TrimSpace(baseURLText) == "" {
		if !baseURLPresent {
			r.add(`%s: thiếu "llm.baseUrl"`, UserConfigLabel)
		} else {
			r.add(`%s: "llm.baseUrl" phải là chuỗi không rỗng`, UserConfigLabel)
		}
	}
	apiKeyText, keyIsString := apiKey.(string)
	if apiKeyPresent && apiKey == nil {
		apiKeyText = ""
	} else if !keyIsString || strings.TrimSpace(apiKeyText) == "" {
		if !apiKeyPresent {
			r.add(`%s: thiếu "llm.apiKey" (chuỗi, hoặc null khi không cần khoá)`, UserConfigLabel)
		} else {
			r.add(`%s: "llm.apiKey" phải là chuỗi không rỗng hoặc null`, UserConfigLabel)
		}
	}
	return LlmTarget{BaseURL: strings.TrimRight(strings.TrimSpace(baseURLText), "/"), APIKey: strings.TrimSpace(apiKeyText)}
}

// LoadConfig reads every setting. Non-secret settings come from config.json, and an env var overrides any of them when
// set (name: the key path in UPPER_SNAKE_CASE, e.g. FEATURE_LEVEL_TECHNICIAN). The chat model endpoint (llm.baseUrl,
// llm.apiKey) comes from ~/.config/retail-care/assistant-gateway/config.json, overridden by LLM_BASE_URL / LLM_API_KEY.
// Secrets come only from .env; EMBED_API_KEY is optional. Nothing has a default in code: a missing, wrong or unknown
// key, or a missing secret, ends in one ConfigError listing all problems.
func LoadConfig(env map[string]string, file any, user any) (*Config, error) {
	r := &reader{}
	root := r.object(applyEnv(file, env, &r.problems), true, "", topKeys)
	get := func(object jsonObject, key string) (any, bool) {
		value, present := object[key]
		return value, present
	}

	llmValue, llmPresent := get(root, "llm")
	llmObject := r.object(llmValue, llmPresent, "llm", []string{"model"})
	llm := userEndpoint(user, env, r)
	llm.Model = r.str(llmObject, "model", "llm.")

	embedValue, embedPresent := get(root, "embed")
	embedObject := r.object(embedValue, embedPresent, "embed", []string{"baseUrl", "model", "timeoutMs"})
	embed := EmbedTarget{LlmTarget: LlmTarget{
		BaseURL: strings.TrimRight(r.str(embedObject, "baseUrl", "embed."), "/"),
		Model:   r.str(embedObject, "model", "embed."),
	}}
	embed.TimeoutMs = r.integer(embedObject, "timeoutMs", "embed.")
	embed.APIKey = strings.TrimSpace(env["EMBED_API_KEY"])

	ragValue, ragPresent := get(root, "rag")
	rag := r.object(ragValue, ragPresent, "rag", []string{"promptBudgetTokens", "chunkTokens", "overlapTokens", "topK", "minScore", "retryMs"})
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

	var think *bool
	thinkValue, thinkPresent := get(root, "think")
	if !thinkPresent {
		r.add(`%s: thiếu "think" (true, false hoặc null)`, ConfigFile)
	} else if value, isBool := thinkValue.(bool); isBool {
		think = &value
	} else if thinkValue != nil {
		r.add(`%s: "think" phải là true, false hoặc null`, ConfigFile)
	}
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
	config.LLM = llm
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
	}
	config.FirstByteTimeoutMs = r.integer(root, "firstByteTimeoutMs", "")
	config.WarmUpTimeoutMs = r.integer(root, "warmUpTimeoutMs", "")
	config.Health = HealthOptions{
		IntervalMs:     r.integer(health, "intervalMs", "health."),
		TimeoutMs:      r.integer(health, "timeoutMs", "health."),
		ActiveWindowMs: r.integer(health, "activeWindowMs", "health."),
		RetryAfterMs:   r.integer(health, "retryAfterMs", "health."),
	}
	config.NumCtx = r.integer(root, "numCtx", "")
	config.NumPredict = r.integer(root, "numPredict", "")
	config.KeepAlive = r.str(root, "keepAlive", "")
	config.Think = think
	config.PromptVersion = r.str(root, "promptVersion", "")
	config.PromptsDir = r.str(root, "promptsDir", "")
	config.KBDir = r.str(root, "kbDir", "")
	config.ToolsFile = r.str(root, "toolsFile", "")
	config.DataDir = r.str(root, "dataDir", "")
	config.FeatureLevel = map[UserRole]FeatureLevel{Technician: r.level(levels, Technician), Customer: r.level(levels, Customer)}
	config.RateLimitPerMinute = r.integer(root, "rateLimitPerMinute", "")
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
