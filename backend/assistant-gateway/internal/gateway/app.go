package gateway

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
)

type caller struct {
	UserID  int
	RoleID  int
	Role    UserRole
	UserRef string
	Consent *bool
}

type contextKey int

const (
	callerKey contextKey = iota
	correlationKey
)

// Deps are what the HTTP layer needs.
type Deps struct {
	Config *Config
	// The chat model, re-read when llm-api/config.json changes.
	LLM     *LlmSource
	Prompts *PromptBuilder
	Store   *InteractionStore
	// The tool contract (contract/tools.json); clients never supply tools.
	Tools []ContractTool
	// MVP-b retrieval; nil disables it.
	Retriever Retriever
	Cache     *ResponseCache
	Health    *LlmHealth
	Client    *http.Client
	Logger    *StdoutLogger
	// Milliseconds; for the rate limiter and latency.
	Now func() int64
}

type app struct {
	Deps
	limiter *RateLimiter
	queue   *RequestQueue
	guard   LeakGuard
}

// clientMessage is a message the client sent, with unknown fields and `system` messages dropped.
type clientMessage struct {
	Role      string          `json:"role"`
	Content   string          `json:"content"`
	ToolCalls json.RawMessage `json:"tool_calls,omitempty"`
	ToolName  string          `json:"tool_name,omitempty"`
}

type chatRequest struct {
	Model              string           `json:"model"`
	Messages           []map[string]any `json:"messages"`
	Tools              []OllamaTool     `json:"tools,omitempty"`
	Stream             bool             `json:"stream"`
	StreamOptions      map[string]any   `json:"stream_options,omitempty"`
	MaxTokens          int              `json:"max_tokens"`
	Temperature        float64          `json:"temperature"`
	ChatTemplateKwargs map[string]any   `json:"chat_template_kwargs"`
}

func errorBody(code, message string) map[string]string {
	return map[string]string{"code": code, "message": message}
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = w.Write(Marshal(body))
}

func newUUID() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	b[6] = b[6]&0x0f | 0x40
	b[8] = b[8]&0x3f | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}

// sanitizeMessages drops client `system` messages and unknown fields (detailed-spec 6.1 step 3).
func sanitizeMessages(raw json.RawMessage, config *Config) ([]clientMessage, string) {
	var items []json.RawMessage
	if json.Unmarshal(raw, &items) != nil || len(items) == 0 {
		return nil, "messages must be a non-empty array"
	}
	messages := []clientMessage{}
	for _, item := range items {
		var fields map[string]json.RawMessage
		if json.Unmarshal(item, &fields) != nil || fields == nil {
			return nil, "invalid message"
		}
		var role any
		_ = json.Unmarshal(fields["role"], &role)
		if role == "system" {
			continue
		}
		if role != "user" && role != "assistant" && role != "tool" {
			return nil, fmt.Sprintf("unsupported role %v", jsString(role))
		}
		var content string
		if json.Unmarshal(fields["content"], &content) != nil {
			content = ""
		}
		if textLength(content) > config.MaxMessageChars {
			return nil, "message too long"
		}
		message := clientMessage{Role: role.(string), Content: content}
		var toolCalls []json.RawMessage
		if role == "assistant" && json.Unmarshal(fields["tool_calls"], &toolCalls) == nil && toolCalls != nil {
			message.ToolCalls = fields["tool_calls"]
		}
		var toolName string
		if role == "tool" && json.Unmarshal(fields["tool_name"], &toolName) == nil {
			message.ToolName = toolName
		}
		messages = append(messages, message)
	}
	if len(messages) == 0 {
		return nil, "messages must contain a user message"
	}
	// The page sends the whole conversation: keep the newest maxMessages (whole turns) instead of refusing (ADR-014).
	return lastTurns(messages, config.MaxMessages), ""
}

// jsString prints a value like String(value) in JavaScript, for error messages.
func jsString(value any) string {
	if value == nil {
		return "undefined"
	}
	return fmt.Sprint(value)
}

// NewHandler builds the Gateway's HTTP handler.
func NewHandler(deps Deps) http.Handler {
	config := deps.Config
	a := &app{Deps: deps, limiter: NewRateLimiter(config.RateLimit.Requests, config.RateLimit.WindowMs, deps.Now),
		queue: NewRequestQueue(config.Queue, time.Now),
		guard: NewLeakGuard(config, deps.Prompts.Texts)}
	base := config.API.BasePath
	api := http.NewServeMux()
	api.HandleFunc("GET "+base+"/config", a.config)
	api.HandleFunc("GET "+base+"/queue/status", a.queueStatus)
	api.HandleFunc("PUT "+base+"/consent", a.consent)
	api.HandleFunc("POST "+base+"/events", a.events)
	api.HandleFunc("POST "+base+"/chat", a.chat)
	api.HandleFunc("GET "+base+"/admin/llm-target", a.requireAdmin(a.adminGetLlmTarget))
	api.HandleFunc("POST "+base+"/admin/llm-target/check", a.requireAdmin(a.adminCheckLlmTarget))
	api.HandleFunc("PUT "+base+"/admin/llm-target", a.requireAdmin(a.adminUpdateLlmTarget))
	root := http.NewServeMux()
	root.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	root.Handle(base+"/", a.cors(a.authenticate(api)))
	return root
}

func (a *app) cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		header := w.Header()
		if origin := r.Header.Get("Origin"); origin != "" && OriginAllowed(origin, a.Config.CorsOrigins) {
			header.Set("Access-Control-Allow-Origin", origin)
		}
		header.Add("Vary", "Origin")
		api := a.Config.API
		header.Set("Access-Control-Expose-Headers", strings.Join(api.CorsExposeHeaders, ","))
		if r.Method == http.MethodOptions {
			header.Set("Access-Control-Max-Age", strconv.Itoa(api.CorsMaxAgeSeconds))
			header.Set("Access-Control-Allow-Methods", strings.Join(api.CorsAllowMethods, ","))
			header.Set("Access-Control-Allow-Headers", strings.Join(api.CorsAllowHeaders, ","))
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (a *app) authenticate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		correlationID := newUUID()
		w.Header().Set(a.Config.API.Headers.CorrelationID, correlationID)
		token := ""
		if header := r.Header.Get("Authorization"); strings.HasPrefix(header, "Bearer ") {
			token = strings.TrimSpace(header[len("Bearer "):])
		}
		claims, ok := AccessClaims{}, false
		if token != "" {
			claims, ok = VerifyAccessToken(token, a.Config.JWTSecret, a.Config.Auth.TokenType, float64(time.Now().UnixMilli())/1000)
		}
		if !ok {
			reason := "missing_token"
			if token != "" {
				reason = "invalid_or_expired"
			}
			a.Logger.Emit("warn", "auth_failed", map[string]any{
				"correlation_id": correlationID, "method": r.Method, "path": r.URL.Path, "reason": reason,
			})
			writeJSON(w, http.StatusUnauthorized, errorBody("INVALID_TOKEN", a.Prompts.Texts.Errors.InvalidToken))
			return
		}
		role, known := a.Config.Auth.RoleByRoleID[claims.RoleID]
		if !known {
			a.Logger.Emit("warn", "role_denied", map[string]any{
				"correlation_id": correlationID, "role_id": claims.RoleID, "path": r.URL.Path, "reason": "unsupported_role",
			})
			writeJSON(w, http.StatusForbidden, errorBody("FORBIDDEN", a.Prompts.Texts.Errors.RoleUnsupported))
			return
		}
		userRef := a.Store.UserRef(claims.UserID)
		who := caller{UserID: claims.UserID, RoleID: claims.RoleID, Role: role, UserRef: userRef, Consent: a.Store.GetConsent(userRef)}
		ctx := context.WithValue(context.WithValue(r.Context(), callerKey, who), correlationKey, correlationID)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func callerOf(r *http.Request) caller { return r.Context().Value(callerKey).(caller) }

func correlationOf(r *http.Request) string { return r.Context().Value(correlationKey).(string) }

func (a *app) config(w http.ResponseWriter, r *http.Request) {
	who := callerOf(r)
	configured := a.Config.FeatureLevel[who.Role]
	if configured != LevelOff {
		a.Health.Touch()
		if !a.Health.SkipPrimary() {
			target := a.LLM.Current()
			WarmUpRoles(a.Client, target, a.Prompts, a.Tools, []UserRole{who.Role}, a.Config.FeatureLevel,
				time.Duration(a.Config.WarmUpTimeoutMs)*time.Millisecond, a.Logger)
		}
	}
	writeJSON(w, http.StatusOK, struct {
		ContractVersion        int            `json:"contract_version"`
		Role                   UserRole       `json:"role"`
		FeatureLevel           FeatureLevel   `json:"feature_level"`
		ConfiguredFeatureLevel FeatureLevel   `json:"configured_feature_level"`
		PromptVersion          string         `json:"prompt_version"`
		ConsentNoticeVersion   string         `json:"consent_notice_version"`
		Consent                *bool          `json:"consent"`
		LlmStatus              LlmStatus      `json:"llm_status"`
		Tools                  []ContractTool `json:"tools"`
	}{
		ContractVersion: a.Config.API.ContractVersion, Role: who.Role,
		// MVP while the main model is down and the CPU fallback serves (detailed-spec 9.4).
		FeatureLevel: a.Health.EffectiveLevel(configured), ConfiguredFeatureLevel: configured,
		PromptVersion: a.Prompts.Version, ConsentNoticeVersion: a.Config.ConsentNoticeVersion, Consent: who.Consent,
		LlmStatus: a.Health.Value(),
		// The definitions the browser validates arguments against before it calls an API; the model gets the same ones.
		Tools: ToolsFor(a.Tools, who.Role, configured),
	})
}

func (a *app) queueStatus(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, a.queue.Status(callerOf(r).UserRef))
}

func (a *app) consent(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Granted *bool `json:"granted"`
	}
	if json.NewDecoder(r.Body).Decode(&body) != nil || body.Granted == nil {
		writeJSON(w, http.StatusUnprocessableEntity, errorBody("VALIDATION_ERROR", "granted must be boolean"))
		return
	}
	if err := a.Store.SetConsent(callerOf(r).UserRef, *body.Granted, a.Config.ConsentNoticeVersion); err != nil {
		log.Printf("[store] cannot save consent: %v", err)
		writeJSON(w, http.StatusInternalServerError, errorBody("INTERNAL", "cannot save consent"))
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *app) events(w http.ResponseWriter, r *http.Request) {
	who := callerOf(r)
	var body map[string]any
	if json.NewDecoder(r.Body).Decode(&body) != nil || body == nil {
		writeJSON(w, http.StatusUnprocessableEntity, errorBody("VALIDATION_ERROR", "unknown event type"))
		return
	}
	kind, _ := body["type"].(string)
	if !slices.Contains(a.Config.API.EventTypes, kind) {
		writeJSON(w, http.StatusUnprocessableEntity, errorBody("VALIDATION_ERROR", "unknown event type"))
		return
	}
	eventID := correlationOf(r)
	var turn any
	var turnID string
	if id, ok := body["correlation_id"].(string); ok {
		turnID = truncate(id, a.Config.API.MaxIDChars)
		turn = turnID
	}
	eventFields := map[string]any{
		"correlation_id": turn, "event_id": eventID, "type": kind, "role": who.Role, "user_ref": who.UserRef,
	}
	if kind == "rating" {
		if rating, _ := body["rating"].(string); rating != "" {
			eventFields["rating"] = rating
			if rating == "down" && turnID != "" && a.Cache != nil && a.Config.Cache.Enabled {
				delStart := a.Now()
				shortHash, evicted, err := a.Cache.InvalidateByCorrelation(r.Context(), turnID)
				if err != nil {
					a.Logger.Emit("warn", "cache_error", map[string]any{
						"correlation_id": turnID, "event_id": eventID, "role": who.Role,
						"op": "del", "latency_ms": a.Now() - delStart, "error": err.Error(),
					})
				} else if evicted {
					eventFields["cache_evicted"] = true
					eventFields["cache_key"] = shortHash
				}
			}
		}
	}
	a.Logger.Emit("info", "client_event", eventFields)
	if who.Consent != nil && *who.Consent {
		// correlation_id from the client names the chat turn the event is about; keep it to label that LLM call.
		body["correlation_id"], body["event_id"], body["user_ref"], body["role"] = turn, eventID, who.UserRef, who.Role
		a.Store.LogEvent(body)
		a.Store.ApplySessionEvent(who.UserRef, body)
	} else {
		a.Store.LogOps(map[string]any{"kind": "event", "type": kind, "role": who.Role})
	}
	w.WriteHeader(http.StatusAccepted)
}

type adminLlmPayload struct {
	BaseURL     string `json:"base_url"`
	Model       string `json:"model"`
	APIKey      string `json:"api_key"`
	ClearAPIKey bool   `json:"clear_api_key"`
}

func (a *app) requireAdmin(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		who := callerOf(r)
		if who.RoleID != a.Config.Auth.AdminRoleID {
			a.Logger.Emit("warn", "role_denied", map[string]any{
				"correlation_id": correlationOf(r), "user_ref": who.UserRef, "role_id": who.RoleID,
				"path": r.URL.Path, "reason": "admin_required",
			})
			writeJSON(w, http.StatusForbidden, errorBody("FORBIDDEN", "Chỉ quản trị viên mới có quyền cấu hình Steve."))
			return
		}
		next(w, r)
	}
}

func (a *app) parseAdminLlmPayload(r *http.Request) (LlmTarget, string) {
	var body adminLlmPayload
	if json.NewDecoder(r.Body).Decode(&body) != nil {
		return LlmTarget{}, "dữ liệu JSON không hợp lệ"
	}
	baseURL, err := NormalizeLlmURL(body.BaseURL)
	if err != nil {
		return LlmTarget{}, err.Error()
	}
	model := strings.TrimSpace(body.Model)
	if model == "" {
		return LlmTarget{}, "thiếu tên model"
	}
	key := strings.TrimSpace(body.APIKey)
	if body.ClearAPIKey {
		key = ""
	} else if key == "" {
		key = a.LLM.Current().APIKey
	}
	return LlmTarget{BaseURL: baseURL, APIKey: key, Model: model}, ""
}

func (a *app) adminGetLlmTarget(w http.ResponseWriter, _ *http.Request) {
	current := a.LLM.Current()
	writeJSON(w, http.StatusOK, map[string]any{
		"base_url":    current.BaseURL,
		"model":       current.Model,
		"has_api_key": current.APIKey != "",
		"llm_status":  a.Health.Value(),
	})
}

func (a *app) adminCheckLlmTarget(w http.ResponseWriter, r *http.Request) {
	who := callerOf(r)
	correlationID := correlationOf(r)
	target, problem := a.parseAdminLlmPayload(r)
	if problem != "" {
		writeJSON(w, http.StatusUnprocessableEntity, errorBody("VALIDATION_ERROR", problem))
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), time.Duration(a.Config.Health.TimeoutMs)*time.Millisecond)
	defer cancel()
	if err := CheckLlmTarget(ctx, a.Client, target); err != nil {
		a.Logger.Emit("warn", "admin_llm_check", map[string]any{
			"correlation_id": correlationID, "user_ref": who.UserRef,
			"base_url": target.BaseURL, "model": target.Model, "ok": false, "error": err.Error(),
		})
		writeJSON(w, http.StatusBadGateway, errorBody("LLM_CHECK_FAILED", err.Error()))
		return
	}
	a.Logger.Emit("info", "admin_llm_check", map[string]any{
		"correlation_id": correlationID, "user_ref": who.UserRef,
		"base_url": target.BaseURL, "model": target.Model, "ok": true,
	})
	writeJSON(w, http.StatusOK, map[string]any{
		"ok": true, "base_url": target.BaseURL, "model": target.Model,
	})
}

func (a *app) adminUpdateLlmTarget(w http.ResponseWriter, r *http.Request) {
	who := callerOf(r)
	correlationID := correlationOf(r)
	target, problem := a.parseAdminLlmPayload(r)
	if problem != "" {
		writeJSON(w, http.StatusUnprocessableEntity, errorBody("VALIDATION_ERROR", problem))
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), time.Duration(a.Config.Health.TimeoutMs)*time.Millisecond)
	defer cancel()
	if err := CheckLlmTarget(ctx, a.Client, target); err != nil {
		a.Logger.Emit("warn", "admin_llm_update", map[string]any{
			"correlation_id": correlationID, "user_ref": who.UserRef,
			"base_url": target.BaseURL, "model": target.Model, "has_api_key": target.APIKey != "", "ok": false, "error": err.Error(),
		})
		writeJSON(w, http.StatusBadGateway, errorBody("LLM_CHECK_FAILED", err.Error()))
		return
	}
	prev, err := a.LLM.Update(target)
	if err != nil {
		a.Logger.Emit("error", "admin_llm_update", map[string]any{
			"correlation_id": correlationID, "user_ref": who.UserRef,
			"base_url": target.BaseURL, "model": target.Model, "has_api_key": target.APIKey != "", "ok": false, "error": err.Error(),
		})
		writeJSON(w, http.StatusInternalServerError, errorBody("INTERNAL", "không ghi được file cấu hình LLM"))
		return
	}
	a.Health.MarkOK()
	a.Store.LogOps(map[string]any{
		"kind": "llm_target_changed", "correlation_id": correlationID, "user_ref": who.UserRef,
		"old_model": prev.Model, "new_model": target.Model, "new_base_url": target.BaseURL, "has_api_key": target.APIKey != "",
	})
	a.Logger.Emit("info", "admin_llm_update", map[string]any{
		"correlation_id": correlationID, "user_ref": who.UserRef,
		"old_model": prev.Model, "new_model": target.Model, "new_base_url": target.BaseURL,
		"has_api_key": target.APIKey != "", "ok": true,
	})
	writeJSON(w, http.StatusOK, map[string]any{
		"base_url":    target.BaseURL,
		"model":       target.Model,
		"has_api_key": target.APIKey != "",
		"llm_status":  a.Health.Value(),
	})
}

type attempt struct {
	target  LlmTarget
	level   FeatureLevel
	primary bool
}

// flusher returns the writer's Flush, so each NDJSON line reaches the browser at once.
func flusher(w http.ResponseWriter) func() {
	if f, ok := w.(http.Flusher); ok {
		return f.Flush
	}
	return func() {}
}

func (a *app) chat(w http.ResponseWriter, r *http.Request) {
	who := callerOf(r)
	correlationID := correlationOf(r)
	config := a.Config
	level := config.FeatureLevel[who.Role]
	if level == LevelOff {
		writeJSON(w, http.StatusServiceUnavailable, errorBody("DISABLED", a.Prompts.Texts.Errors.Disabled))
		return
	}
	if !a.limiter.Allow(who.UserRef) {
		a.Logger.Emit("warn", "rate_limited", map[string]any{
			"correlation_id": correlationID, "user_ref": who.UserRef, "role": who.Role,
		})
		w.Header().Set("Retry-After", strconv.Itoa(config.API.RetryAfterRateLimitedSeconds))
		writeJSON(w, http.StatusTooManyRequests, errorBody("RATE_LIMITED", a.Prompts.Texts.Errors.RateLimited))
		return
	}
	if length, err := strconv.Atoi(r.Header.Get("Content-Length")); err == nil && length > config.MaxBodyBytes {
		writeJSON(w, http.StatusRequestEntityTooLarge, errorBody("VALIDATION_ERROR", "request too large"))
		return
	}
	raw, err := io.ReadAll(io.LimitReader(r.Body, int64(config.MaxBodyBytes)+1))
	if err != nil || len(raw) > config.MaxBodyBytes {
		writeJSON(w, http.StatusRequestEntityTooLarge, errorBody("VALIDATION_ERROR", "request too large"))
		return
	}
	var body map[string]json.RawMessage
	if json.Unmarshal(raw, &body) != nil || body == nil {
		writeJSON(w, http.StatusUnprocessableEntity, errorBody("VALIDATION_ERROR", "invalid JSON"))
		return
	}
	messages, problem := sanitizeMessages(body["messages"], config)
	if problem != "" {
		writeJSON(w, http.StatusUnprocessableEntity, errorBody("VALIDATION_ERROR", problem))
		return
	}
	// The client may only narrow the tools to none (a customer account without a customer profile, spec 5.2).
	toolsOff := r.Header.Get(config.API.Headers.Tools) == config.API.ToolsOffValue
	conversationID := truncate(r.Header.Get(config.API.Headers.ConversationID), config.API.MaxIDChars)
	if conversationID == "" {
		conversationID = "unknown"
	}

	lastMsg := messages[len(messages)-1]
	isToolFollowUp := lastMsg.Role == "tool"

	// Exact-match Redis cache sits BEFORE RequestQueue so cached non-tool replies never consume queue slots or wait behind slow GPU turns.
	cacheEnabled := a.Cache != nil && config.Cache.Enabled
	cacheHeader := ""
	cacheKey := ""
	shortCacheKey := ""
	if cacheEnabled {
		if HasToolHistory(messages) {
			cacheHeader = "SKIP"
			a.Logger.Emit("info", "cache_skip", map[string]any{
				"correlation_id": correlationID, "conversation_id": conversationID,
				"user_ref": who.UserRef, "role": who.Role, "reason": "tool_history",
			})
		} else if a.Health.SkipPrimary() {
			cacheHeader = "SKIP"
			a.Logger.Emit("info", "cache_skip", map[string]any{
				"correlation_id": correlationID, "conversation_id": conversationID,
				"user_ref": who.UserRef, "role": who.Role, "reason": "primary_down",
			})
		} else {
			currentTarget := a.LLM.Current()
			baseSystem, promptErr := a.Prompts.Build(who.Role, level, nil)
			if promptErr == nil {
				var roleTools []OllamaTool
				if !toolsOff {
					for _, tool := range ToolsFor(a.Tools, who.Role, level) {
						roleTools = append(roleTools, ToOllamaTool(tool))
					}
				}
				keptForCache, _ := fitContext(baseSystem, roleTools, messages, config.NumCtx-config.NumPredict-config.ContextMarginTokens)
				cacheKey, shortCacheKey = BuildCacheKey(config.Cache.KeyPrefix, CacheKeyInput{
					Role:          who.Role,
					FeatureLevel:  level,
					ToolsOff:      toolsOff,
					Model:         currentTarget.Model,
					PromptVersion: a.Prompts.Version,
					KBVersion:     a.Prompts.KbVersion(),
					PromptHash:    HashPrompt(baseSystem),
					Messages:      keptForCache,
				})
				lookupStart := a.Now()
				cached, hit, cacheErr := a.Cache.Get(r.Context(), cacheKey)
				lookupMs := max(a.Now()-lookupStart, 0)
				if cacheErr != nil {
					cacheHeader = "MISS"
					a.Logger.Emit("warn", "cache_error", map[string]any{
						"correlation_id": correlationID, "conversation_id": conversationID,
						"user_ref": who.UserRef, "role": who.Role, "op": "get",
						"cache_key": shortCacheKey, "latency_ms": lookupMs, "error": cacheErr.Error(),
					})
				} else if hit {
					if !cached.LeakBlocked {
						if bindErr := a.Cache.BindCorrelation(r.Context(), correlationID, cacheKey); bindErr != nil {
							a.Logger.Emit("warn", "cache_error", map[string]any{
								"correlation_id": correlationID, "conversation_id": conversationID,
								"user_ref": who.UserRef, "role": who.Role, "op": "bind_corr",
								"cache_key": shortCacheKey, "error": bindErr.Error(),
							})
						}
					}
					header := w.Header()
					header.Set("Content-Type", "application/x-ndjson")
					header.Set("Cache-Control", "no-cache")
					header.Set("X-Accel-Buffering", "no")
					header.Set(config.API.Headers.CorrelationID, correlationID)
					header.Set(config.API.Headers.FeatureLevel, string(level))
					header.Set(config.Cache.ResponseHeader, "HIT")
					w.WriteHeader(http.StatusOK)

					streamStart := a.Now()
					chunksSent, streamErr := StreamCachedReply(r.Context(), w, flusher(w), *cached, config.Cache.Stream)
					streamMs := max(a.Now()-streamStart, 0)
					totalMs := max(a.Now()-lookupStart, 0)
					hitFields := map[string]any{
						"correlation_id": correlationID, "conversation_id": conversationID,
						"user_ref": who.UserRef, "role": who.Role, "model": cached.Model,
						"feature_level": level, "cache_key": shortCacheKey,
						"lookup_ms": lookupMs, "stream_ms": streamMs, "latency_ms": totalMs,
						"chunks": chunksSent, "leak_blocked": cached.LeakBlocked,
					}
					if cached.OutputTokens != nil {
						hitFields["output_tokens"] = *cached.OutputTokens
					}
					a.Logger.Emit("info", "cache_hit", hitFields)
					if streamErr == nil {
						a.logCachedTurn(who, correlationID, conversationID, level, *cached, baseSystem, roleTools, !toolsOff, keptForCache, lookupMs, totalMs)
					}
					return
				} else {
					cacheHeader = "MISS"
					a.Logger.Emit("info", "cache_miss", map[string]any{
						"correlation_id": correlationID, "conversation_id": conversationID,
						"user_ref": who.UserRef, "role": who.Role, "model": currentTarget.Model,
						"feature_level": level, "cache_key": shortCacheKey, "lookup_ms": lookupMs,
					})
				}
			}
		}
	}

	dedupKey := DedupKey(who.UserRef, conversationID, lastMsg.Role, lastMsg.Content)
	release, waitMs, qErr := a.queue.Acquire(r.Context(), who.UserRef, dedupKey, isToolFollowUp)
	if qErr != nil {
		st := a.queue.Status(who.UserRef)
		switch {
		case errors.Is(qErr, ErrQueueDuplicate):
			a.Logger.Emit("warn", "queue_rejected", map[string]any{
				"correlation_id": correlationID, "user_ref": who.UserRef, "role": who.Role,
				"reason": "duplicate", "queue_size": st.QueueSize, "user_pending": st.UserPending,
			})
			writeJSON(w, http.StatusConflict, errorBody("DUPLICATE_REQUEST", ""))
		case errors.Is(qErr, ErrQueueUserLimit):
			a.Logger.Emit("warn", "queue_rejected", map[string]any{
				"correlation_id": correlationID, "user_ref": who.UserRef, "role": who.Role,
				"reason": "user_limit", "queue_size": st.QueueSize, "user_pending": st.UserPending,
			})
			writeJSON(w, http.StatusTooManyRequests, errorBody("QUEUE_USER_LIMIT", a.Prompts.Texts.Queue.UserLimit))
		case errors.Is(qErr, ErrQueueFull):
			a.Logger.Emit("warn", "queue_rejected", map[string]any{
				"correlation_id": correlationID, "user_ref": who.UserRef, "role": who.Role,
				"reason": "queue_full", "queue_size": st.QueueSize, "user_pending": st.UserPending,
			})
			writeJSON(w, http.StatusServiceUnavailable, errorBody("QUEUE_FULL", a.Prompts.Texts.Queue.Full))
		case errors.Is(qErr, ErrQueueExpired):
			lastUserText := lastMsg.Content
			for i := len(messages) - 1; i >= 0; i-- {
				if messages[i].Role == "user" {
					lastUserText = messages[i].Content
					break
				}
			}
			a.Logger.Emit("warn", "queue_expired", map[string]any{
				"correlation_id": correlationID, "user_ref": who.UserRef, "role": who.Role,
				"wait_ms": waitMs, "queue_size": st.QueueSize, "user_pending": st.UserPending,
			})
			msg := strings.ReplaceAll(a.Prompts.Texts.Queue.Expired, "{message}", lastUserText)
			writeJSON(w, http.StatusRequestTimeout, errorBody("QUEUE_EXPIRED", msg))
		default:
			w.WriteHeader(http.StatusRequestTimeout)
		}
		return
	}
	defer release()

	// MVP-b: retrieve for the latest user message; failures mean "no document", never a failed turn.
	var retrieved []ScoredChunk
	if a.Retriever != nil && a.Prompts.UsesRag(who.Role) {
		question := ""
		for i := len(messages) - 1; i >= 0; i-- {
			if messages[i].Role == "user" {
				question = messages[i].Content
				break
			}
		}
		if retrieved, err = a.Retriever.Retrieve(r.Context(), who.Role, question); err != nil {
			log.Printf("[rag] %s retrieval failed: %v", correlationID, err)
			retrieved = nil
		}
	}

	// Returns the request, system prompt, and client messages it carries, after dropping old turns to fit numCtx (ADR-014).
	buildRequest := func(effective FeatureLevel, target LlmTarget) (chatRequest, string, []clientMessage, error) {
		system, err := a.Prompts.Build(who.Role, effective, retrieved)
		if err != nil {
			return chatRequest{}, "", nil, err
		}
		var tools []OllamaTool
		if !toolsOff {
			for _, tool := range ToolsFor(a.Tools, who.Role, effective) {
				tools = append(tools, ToOllamaTool(tool))
			}
		}
		kept, _ := fitContext(system, tools, messages, config.NumCtx-config.NumPredict-config.ContextMarginTokens)
		request := chatRequest{
			Model:              target.Model,
			Messages:           ToOpenAIMessages(system, kept),
			Tools:              tools,
			Stream:             true,
			StreamOptions:      map[string]any{"include_usage": true},
			MaxTokens:          config.NumPredict,
			Temperature:        config.Temperature,
			ChatTemplateKwargs: map[string]any{"enable_thinking": false},
		}
		return request, system, kept, nil
	}

	a.Health.Touch()
	// The main model failed recently: go straight to the fallback instead of waiting for its timeout each turn.
	var attempts []attempt
	if !a.Health.SkipPrimary() {
		attempts = append(attempts, attempt{target: a.LLM.Current(), level: level, primary: true})
	}
	if config.FallbackLLM != nil {
		attempts = append(attempts, attempt{target: *config.FallbackLLM, level: LevelMVP})
	}

	started := a.Now()
	for _, try := range attempts {
		request, system, sentMessages, err := buildRequest(try.level, try.target)
		if err != nil {
			log.Printf("[chat] %s prompt: %v", correlationID, err)
			writeJSON(w, http.StatusInternalServerError, errorBody("INTERNAL", "prompt files unreadable"))
			return
		}
		upstream, done, err := PostChat(r.Context(), a.Client, try.target, Marshal(request), time.Duration(config.FirstByteTimeoutMs)*time.Millisecond)
		if err != nil {
			log.Printf("[chat] %s %s: %v", correlationID, try.target.BaseURL, err)
			if try.primary && isUpstream(err) {
				a.Health.MarkDown()
			}
			continue
		}
		if try.primary {
			a.Health.MarkOK()
		}
		header := w.Header()
		header.Set("Content-Type", "application/x-ndjson")
		header.Set("Cache-Control", "no-cache")
		header.Set("X-Accel-Buffering", "no")
		header.Set(config.API.Headers.CorrelationID, correlationID)
		header.Set(config.API.Headers.FeatureLevel, string(try.level))
		if cacheHeader != "" {
			header.Set(config.Cache.ResponseHeader, cacheHeader)
		}
		w.WriteHeader(http.StatusOK)

		// Translate vLLM SSE -> NDJSON and cut the reply if it starts reciting the system prompt's rules.
		var sent bytes.Buffer
		leakTriggered := false
		ndjsonStream := OpenAIToOllamaStream(try.target.Model, upstream.Body)
		thinkingChars, streamErr := a.guard.Stream(io.MultiWriter(w, &sent), flusher(w), ndjsonStream, a.guard.SecretWindows(system), func() {
			leakTriggered = true
			log.Printf("[guard] %s reply cut: it repeated the system prompt", correlationID)
			a.Store.LogOps(map[string]any{"kind": "prompt_leak_blocked", "correlation_id": correlationID, "role": who.Role})
			a.Logger.Emit("warn", "prompt_leak_blocked", map[string]any{"correlation_id": correlationID, "role": who.Role})
		})
		ndjsonStream.Close()
		done()
		if streamErr != nil {
			log.Printf("[chat] %s stream ended early: %v", correlationID, streamErr)
		}
		summary := withThinking(SummarizeStream(sent.String()), thinkingChars)
		// The logged conversation is what the model saw (old turns dropped), so a training sample matches it.
		a.logTurn(who, correlationID, conversationID, try, request, system, !toolsOff, leakTriggered, sentMessages, len(messages)-len(sentMessages), retrieved,
			summary, a.Now()-started)
		if cacheEnabled && cacheKey != "" {
			a.maybeStoreCache(r.Context(), who, correlationID, conversationID, try, cacheKey, shortCacheKey, summary, leakTriggered, streamErr)
		}
		return
	}
	a.Store.LogOps(map[string]any{"kind": "llm_call", "correlation_id": correlationID, "role": who.Role, "error": "unavailable",
		"latency_ms": a.Now() - started})
	a.Logger.Emit("error", "llm_unavailable", map[string]any{
		"correlation_id": correlationID, "role": who.Role, "user_ref": who.UserRef, "latency_ms": a.Now() - started, "error": "unavailable",
	})
	w.Header().Set("Retry-After", strconv.Itoa(config.API.RetryAfterUnavailableSeconds))
	writeJSON(w, http.StatusServiceUnavailable, errorBody("UNAVAILABLE", a.Prompts.Texts.Errors.Unavailable))
}

// withThinking adds the size of the thinking the guard kept from the client (it is not in what was sent).
func withThinking(summary ChatSummary, chars int) ChatSummary {
	summary.ThinkingChars += chars
	return summary
}

func (a *app) maybeStoreCache(ctx context.Context, who caller, correlationID, conversationID string, try attempt,
	cacheKey, shortKey string, summary ChatSummary, leakTriggered bool, streamErr error) {
	skip := func(reason string) {
		a.Logger.Emit("info", "cache_skip", map[string]any{
			"correlation_id": correlationID, "conversation_id": conversationID,
			"user_ref": who.UserRef, "role": who.Role, "cache_key": shortKey, "reason": reason,
		})
	}
	if !try.primary {
		skip("degraded")
		return
	}
	if streamErr != nil || summary.Error != "" {
		skip("stream_error")
		return
	}
	if len(summary.ToolCalls) > 0 {
		skip("tool_call")
		return
	}

	var entry CachedReply
	if leakTriggered {
		// Store ONLY the clean refusal text (never the partial leaked words emitted before LeakGuard cut the stream).
		entry = CachedReply{
			Model:        try.target.Model,
			FeatureLevel: try.level,
			Content:      a.guard.Refusal,
			LeakBlocked:  true,
			PromptTokens: summary.PromptTokens,
			OutputTokens: summary.OutputTokens,
			CachedAt:     time.Now().UTC().Format(a.Config.Data.TimestampLayout),
		}
	} else {
		if summary.DoneReason != "stop" {
			skip("non_stop")
			return
		}
		if strings.TrimSpace(summary.Content) == "" {
			skip("empty_reply")
			return
		}
		entry = CachedReply{
			Model:        try.target.Model,
			FeatureLevel: try.level,
			Content:      summary.Content,
			LeakBlocked:  false,
			PromptTokens: summary.PromptTokens,
			OutputTokens: summary.OutputTokens,
			CachedAt:     time.Now().UTC().Format(a.Config.Data.TimestampLayout),
		}
	}

	storeStart := a.Now()
	if err := a.Cache.Set(ctx, cacheKey, entry); err != nil {
		a.Logger.Emit("warn", "cache_error", map[string]any{
			"correlation_id": correlationID, "conversation_id": conversationID,
			"user_ref": who.UserRef, "role": who.Role, "op": "set",
			"cache_key": shortKey, "latency_ms": max(a.Now()-storeStart, 0), "error": err.Error(),
		})
		return
	}
	if !entry.LeakBlocked {
		if err := a.Cache.BindCorrelation(ctx, correlationID, cacheKey); err != nil {
			a.Logger.Emit("warn", "cache_error", map[string]any{
				"correlation_id": correlationID, "conversation_id": conversationID,
				"user_ref": who.UserRef, "role": who.Role, "op": "bind_corr",
				"cache_key": shortKey, "error": err.Error(),
			})
		}
	}
	storeFields := map[string]any{
		"correlation_id": correlationID, "conversation_id": conversationID,
		"user_ref": who.UserRef, "role": who.Role, "model": try.target.Model,
		"cache_key": shortKey, "ttl_s": a.Config.Cache.TTLSeconds,
		"store_ms": max(a.Now()-storeStart, 0), "leak_blocked": entry.LeakBlocked,
	}
	if summary.OutputTokens != nil {
		storeFields["output_tokens"] = *summary.OutputTokens
	}
	a.Logger.Emit("info", "cache_store", storeFields)
}

func (a *app) logCachedTurn(who caller, correlationID, conversationID string, level FeatureLevel,
	cached CachedReply, system string, tools []OllamaTool, toolsEnabled bool, messages []clientMessage, lookupMs, totalMs int64) {
	a.Store.LogOps(map[string]any{
		"kind": "cache_hit", "correlation_id": correlationID, "user_ref": who.UserRef, "role": who.Role,
		"model": cached.Model, "latency_ms": totalMs, "lookup_ms": lookupMs, "gpu_ms": int64(0),
		"leak_blocked": cached.LeakBlocked,
	})
	if who.Consent == nil || !*who.Consent {
		return
	}
	a.Store.LogConversation(conversationID, who.UserRef, string(who.Role), string(level))
	if tools == nil {
		tools = []OllamaTool{}
	}
	writeTools := map[string]bool{}
	for _, t := range a.Tools {
		if t.Kind == "write" {
			writeTools[t.Name] = true
		}
	}
	consentVer := a.Store.GetConsentVersion(who.UserRef)
	if consentVer == "" {
		consentVer = a.Config.ConsentNoticeVersion
	}
	a.Store.RecordSessionTurn(SessionTurnInput{
		UserRef:        who.UserRef,
		ConsentVersion: consentVer,
		Role:           who.Role,
		FeatureLevel:   level,
		Model:          cached.Model,
		PromptVersion:  a.Prompts.Version,
		KBVersion:      a.Prompts.KbVersion(),
		SystemPrompt:   system,
		Tools:          tools,
		ToolsEnabled:   toolsEnabled,
		WriteToolNames: writeTools,
		ConversationID: conversationID,
		CorrelationID:  correlationID,
		SentMessages:   messages,
		Summary: ChatSummary{
			Content:      cached.Content,
			ToolCalls:    []json.RawMessage{},
			PromptTokens: cached.PromptTokens,
			OutputTokens: cached.OutputTokens,
			DoneReason:   "stop",
		},
		LeakGuardTriggered: cached.LeakBlocked,
		Degraded:           false,
		CacheHit:           true,
		LatencyMs:          totalMs,
	})
}

func (a *app) logTurn(who caller, correlationID, conversationID string, try attempt, request chatRequest,
	system string, toolsEnabled, leakTriggered bool, messages []clientMessage, dropped int, retrieved []ScoredChunk, summary ChatSummary, latencyMs int64) {
	// Rough GPU time for budget tracking (detailed-spec 9.4.2): the main model works for the whole stream.
	var gpuMs int64
	if try.primary {
		gpuMs = latencyMs
	}
	ops := map[string]any{
		"kind": "llm_call", "correlation_id": correlationID, "user_ref": who.UserRef, "role": who.Role,
		"model": try.target.Model, "degraded": !try.primary, "latency_ms": latencyMs, "kb_chunks": len(retrieved), "gpu_ms": gpuMs,
	}
	if summary.PromptTokens != nil {
		ops["prompt_tokens"] = *summary.PromptTokens
	}
	if summary.OutputTokens != nil {
		ops["output_tokens"] = *summary.OutputTokens
	}
	if summary.Error != "" {
		ops["error"] = summary.Error
	}
	if summary.DoneReason != "" {
		ops["done_reason"] = summary.DoneReason
	}
	for key, value := range map[string]*int64{"load_ms": summary.LoadMs, "prompt_eval_ms": summary.PromptEvalMs, "eval_ms": summary.EvalMs} {
		if value != nil {
			ops[key] = *value
		}
	}
	if summary.ThinkingChars > 0 {
		ops["thinking_chars"] = summary.ThinkingChars
	}
	if dropped > 0 {
		ops["dropped_messages"] = dropped
	}
	a.Store.LogOps(ops)
	stdoutFields := map[string]any{
		"correlation_id": correlationID, "conversation_id": conversationID, "user_ref": who.UserRef,
		"role": who.Role, "model": try.target.Model, "feature_level": try.level,
		"degraded": !try.primary, "latency_ms": latencyMs, "kb_chunks": len(retrieved), "gpu_ms": gpuMs,
	}
	for _, key := range []string{"prompt_tokens", "output_tokens", "error", "done_reason", "load_ms", "prompt_eval_ms", "eval_ms", "thinking_chars", "dropped_messages"} {
		if value, ok := ops[key]; ok {
			stdoutFields[key] = value
		}
	}
	level := "info"
	if summary.Error != "" {
		level = "error"
	}
	a.Logger.Emit(level, "llm_call", stdoutFields)
	if latencyMs > int64(a.Config.SlowLlmWarnMs) {
		a.Logger.Emit("warn", "llm_call_warn", map[string]any{
			"correlation_id": correlationID, "conversation_id": conversationID,
			"user_ref": who.UserRef, "role": who.Role, "model": try.target.Model,
			"content": "Slow response detected", "latency_ms": latencyMs,
			"threshold_ms": a.Config.SlowLlmWarnMs,
		})
	}
	if who.Consent == nil || !*who.Consent {
		return
	}
	a.Store.LogConversation(conversationID, who.UserRef, string(who.Role), string(try.level))
	tools := request.Tools
	if tools == nil {
		tools = []OllamaTool{}
	}
	chunks := make([]map[string]any, len(retrieved))
	for i, chunk := range retrieved {
		chunks[i] = map[string]any{"id": chunk.ID, "score": math.Round(chunk.Score*1000) / 1000}
	}
	call := map[string]any{
		"correlation_id": correlationID, "conversation_id": conversationID, "user_ref": who.UserRef, "role": who.Role,
		"model": try.target.Model, "prompt_version": a.Prompts.Version, "kb_version": a.Prompts.KbVersion(),
		"feature_level": try.level, "messages": messages, "tools": tools, "kb_chunks": chunks,
		"response":   map[string]any{"content": summary.Content, "tool_calls": summary.ToolCalls},
		"latency_ms": latencyMs,
	}
	if summary.PromptTokens != nil {
		call["prompt_tokens"] = *summary.PromptTokens
	}
	if summary.OutputTokens != nil {
		call["output_tokens"] = *summary.OutputTokens
	}
	a.Store.LogLlmCall(call)

	writeTools := map[string]bool{}
	for _, t := range a.Tools {
		if t.Kind == "write" {
			writeTools[t.Name] = true
		}
	}
	consentVer := a.Store.GetConsentVersion(who.UserRef)
	if consentVer == "" {
		consentVer = a.Config.ConsentNoticeVersion
	}
	a.Store.RecordSessionTurn(SessionTurnInput{
		UserRef:            who.UserRef,
		ConsentVersion:     consentVer,
		Role:               who.Role,
		FeatureLevel:       try.level,
		Model:              try.target.Model,
		PromptVersion:      a.Prompts.Version,
		KBVersion:          a.Prompts.KbVersion(),
		SystemPrompt:       system,
		Tools:              tools,
		ToolsEnabled:       toolsEnabled,
		WriteToolNames:     writeTools,
		ConversationID:     conversationID,
		CorrelationID:      correlationID,
		SentMessages:       messages,
		Retrieved:          retrieved,
		Summary:            summary,
		LeakGuardTriggered: leakTriggered,
		Degraded:           !try.primary,
		LatencyMs:          latencyMs,
	})
}
