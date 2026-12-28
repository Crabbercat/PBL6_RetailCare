package gateway

import (
	"context"
	"io"
	"net/http"
	"sync"
	"time"
)

// LlmStatus is unknown, ok, degraded (down, fallback serving) or unavailable (down, no fallback).
type LlmStatus string

// LlmHealth is the health of the main (GPU) model, detailed-spec 9.4: periodic GET /api/tags while the assistant is in
// use, plus the outcome of every chat turn. While it is down and a CPU fallback exists, the effective level drops to
// MVP and is restored once a check or a turn succeeds again.
type LlmHealth struct {
	mu           sync.Mutex
	target       func() LlmTarget
	options      HealthOptions
	hasFallback  bool
	client       *http.Client
	now          func() int64
	status       string // unknown | ok | unavailable
	downUntil    int64
	lastActivity int64
	active       bool
	// OnChange runs when the effective LlmStatus transitions (set before serving).
	OnChange func(from, to LlmStatus, reason string)
}

// NewLlmHealth creates the health tracker; target gives the main model of the moment, now returns milliseconds.
func NewLlmHealth(target func() LlmTarget, options HealthOptions, hasFallback bool, client *http.Client, now func() int64) *LlmHealth {
	return &LlmHealth{target: target, options: options, hasFallback: hasFallback, client: client, now: now, status: "unknown"}
}

// Touch records that a user opened the chat or sent a message.
func (h *LlmHealth) Touch() {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.lastActivity, h.active = h.now(), true
}

func (h *LlmHealth) effectiveLocked() LlmStatus {
	if h.status == "unavailable" {
		if h.hasFallback {
			return "degraded"
		}
		return "unavailable"
	}
	return LlmStatus(h.status)
}

func (h *LlmHealth) transition(nextStatus string, downUntil int64, reason string) {
	h.mu.Lock()
	prev := h.effectiveLocked()
	h.status, h.downUntil = nextStatus, downUntil
	curr := h.effectiveLocked()
	cb := h.OnChange
	h.mu.Unlock()
	if cb != nil && prev != curr {
		cb(prev, curr, reason)
	}
}

// MarkOK records a working main model.
func (h *LlmHealth) MarkOK() {
	h.transition("ok", 0, "ok")
}

// MarkDown records a failed main model.
func (h *LlmHealth) MarkDown() {
	h.transition("unavailable", h.now()+int64(h.options.RetryAfterMs), "upstream_error")
}

// Reset forgets the status: the main model was replaced, so the old one's failures say nothing about it.
func (h *LlmHealth) Reset() {
	h.transition("unknown", 0, "target_changed")
}

// SkipPrimary says to skip the main model for this turn: it failed recently and there is a fallback to use instead.
func (h *LlmHealth) SkipPrimary() bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.hasFallback && h.status == "unavailable" && h.now() < h.downUntil
}

// Value is the status reported to clients.
func (h *LlmHealth) Value() LlmStatus {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.status == "unavailable" {
		if h.hasFallback {
			return "degraded"
		}
		return "unavailable"
	}
	return LlmStatus(h.status)
}

// EffectiveLevel is the level actually offered: MVP while the main model is down and the fallback serves.
func (h *LlmHealth) EffectiveLevel(configured FeatureLevel) FeatureLevel {
	if configured != LevelOff && h.Value() == "degraded" {
		return LevelMVP
	}
	return configured
}

// Check asks the main vLLM/OpenAI-compatible server for its loaded models.
func (h *LlmHealth) Check(ctx context.Context) {
	ctx, cancel := context.WithTimeout(ctx, time.Duration(h.options.TimeoutMs)*time.Millisecond)
	defer cancel()
	target := h.target()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, target.BaseURL+"/v1/models", nil)
	if err != nil {
		h.MarkDown()
		return
	}
	if target.APIKey != "" {
		request.Header.Set("Authorization", "Bearer "+target.APIKey)
	}
	response, err := h.client.Do(request)
	if err != nil {
		h.MarkDown()
		return
	}
	_, _ = io.Copy(io.Discard, response.Body)
	response.Body.Close()
	if response.StatusCode >= 200 && response.StatusCode < 300 {
		h.MarkOK()
	} else {
		h.MarkDown()
	}
}

// Tick is one scheduled run: it checks only while the assistant is in use.
func (h *LlmHealth) Tick(ctx context.Context) {
	h.mu.Lock()
	inUse := h.active && h.now()-h.lastActivity <= int64(h.options.ActiveWindowMs)
	h.mu.Unlock()
	if inUse {
		h.Check(ctx)
	}
}

// Start runs Tick every IntervalMs until the context ends.
func (h *LlmHealth) Start(ctx context.Context) {
	ticker := time.NewTicker(time.Duration(h.options.IntervalMs) * time.Millisecond)
	go func() {
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				h.Tick(ctx)
			}
		}
	}()
}
