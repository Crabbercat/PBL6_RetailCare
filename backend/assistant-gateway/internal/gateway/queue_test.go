package gateway

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestRequestQueueDedupAndRelease(t *testing.T) {
	q := NewRequestQueue(QueueConfig{
		Concurrency: 1, MaxCapacity: 10, MaxPerUser: 3, ResumeBelowPerUser: 2, MaxWaitMs: 5000,
	}, time.Now)

	key := DedupKey("u1", "c1", "user", "  Xin   chào  ")
	sameKey := DedupKey("u1", "c1", "user", "xin chào")
	if key != sameKey {
		t.Fatalf("expected normalized dedup keys to match: %s vs %s", key, sameKey)
	}

	release, _, err := q.Acquire(context.Background(), "u1", key, false)
	if err != nil {
		t.Fatalf("first acquire failed: %v", err)
	}

	// Duplicate while active -> ErrQueueDuplicate
	if _, _, err := q.Acquire(context.Background(), "u1", sameKey, false); !errors.Is(err, ErrQueueDuplicate) {
		t.Fatalf("expected ErrQueueDuplicate, got %v", err)
	}

	// Tool follow-up bypasses dedup/user-limit
	release()

	// After release, the same question is accepted again
	release2, _, err := q.Acquire(context.Background(), "u1", sameKey, false)
	if err != nil {
		t.Fatalf("acquire after release failed: %v", err)
	}
	release2()
}

func TestRequestQueuePerUserLimitAndMaxCapacity(t *testing.T) {
	q := NewRequestQueue(QueueConfig{
		Concurrency: 1, MaxCapacity: 3, MaxPerUser: 3, ResumeBelowPerUser: 2, MaxWaitMs: 5000,
	}, time.Now)

	// 1 active for u1
	rel1, _, err := q.Acquire(context.Background(), "u1", DedupKey("u1", "c1", "user", "q1"), false)
	if err != nil {
		t.Fatal(err)
	}

	// 2 queued for u1 (total 3 = maxPerUser)
	var wg sync.WaitGroup
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	for _, msg := range []string{"q2", "q3"} {
		wg.Add(1)
		go func(m string) {
			defer wg.Done()
			rel, _, err := q.Acquire(ctx, "u1", DedupKey("u1", "c1", "user", m), false)
			if err == nil {
				rel()
			}
		}(msg)
	}
	waitFor(t, func() bool { return q.Status("u1").UserPending == 3 })

	// 4th request from u1 -> ErrQueueUserLimit
	if _, _, err := q.Acquire(context.Background(), "u1", DedupKey("u1", "c1", "user", "q4"), false); !errors.Is(err, ErrQueueUserLimit) {
		t.Fatalf("expected ErrQueueUserLimit, got %v", err)
	}
	if !q.Status("u1").UserBlocked {
		t.Fatalf("expected UserBlocked=true when pending=3")
	}

	// Add 1 more from u2 to reach maxCapacity=3 pending
	wg.Add(1)
	go func() {
		defer wg.Done()
		rel, _, err := q.Acquire(ctx, "u2", DedupKey("u2", "c2", "user", "q1"), false)
		if err == nil {
			rel()
		}
	}()
	waitFor(t, func() bool { return q.Status("u2").QueueSize == 3 })

	// Another user u3 hits maxCapacity -> ErrQueueFull
	if _, _, err := q.Acquire(context.Background(), "u3", DedupKey("u3", "c3", "user", "q1"), false); !errors.Is(err, ErrQueueFull) {
		t.Fatalf("expected ErrQueueFull, got %v", err)
	}

	rel1()
	wg.Wait()
	if st := q.Status("u1"); st.UserPending != 0 || st.QueueSize != 0 || st.Active != 0 {
		t.Fatalf("expected clean queue after drain, got %+v", st)
	}
}

func TestRequestQueueExpiresAfterMaxWait(t *testing.T) {
	q := NewRequestQueue(QueueConfig{
		Concurrency: 1, MaxCapacity: 10, MaxPerUser: 3, ResumeBelowPerUser: 2, MaxWaitMs: 40,
	}, time.Now)

	rel1, _, err := q.Acquire(context.Background(), "u1", DedupKey("u1", "c1", "user", "hold"), false)
	if err != nil {
		t.Fatal(err)
	}
	defer rel1()

	_, _, err = q.Acquire(context.Background(), "u2", DedupKey("u2", "c2", "user", "expired-q"), false)
	if !errors.Is(err, ErrQueueExpired) {
		t.Fatalf("expected ErrQueueExpired, got %v", err)
	}
}

func TestChatQueueEndpointsAndResponses(t *testing.T) {
	releaseLLM := make(chan struct{})
	started := make(chan struct{}, 4)
	llm := newFakeLLM(t, func(call llmCall, w http.ResponseWriter, _ *http.Request) {
		if call.Body["stream"] == true {
			started <- struct{}{}
			<-releaseLLM
			w.Header().Set("Content-Type", "text/event-stream")
			_, _ = w.Write([]byte(okSSE("Xong")))
			return
		}
		_, _ = w.Write([]byte(`{"choices":[{"message":{"role":"assistant","content":"ok"}}]}`))
	})

	app := buildApp(t, map[string]any{
		"queue": map[string]any{
			"concurrency": 1, "maxCapacity": 10, "maxPerUser": 2, "resumeBelowPerUser": 1, "maxWaitMs": 60,
		},
	}, llm, nil)

	// Start 1st chat turn (holds the single slot)
	done1 := make(chan int, 1)
	go func() {
		res := app.chat(customerToken, map[string]any{"messages": []any{userMessage("Câu hỏi 1")}}, nil)
		done1 <- res.Code
	}()
	<-started

	// Duplicate while in-flight -> 409 DUPLICATE_REQUEST with empty message
	dup := app.chat(customerToken, map[string]any{"messages": []any{userMessage("  câu   hỏi 1 ")}} , nil)
	if dup.Code != http.StatusConflict {
		t.Fatalf("expected 409 for duplicate, got %d: %s", dup.Code, dup.Body.String())
	}
	var dupBody map[string]string
	_ = json.Unmarshal(dup.Body.Bytes(), &dupBody)
	if dupBody["code"] != "DUPLICATE_REQUEST" || dupBody["message"] != "" {
		t.Fatalf("unexpected duplicate body: %v", dupBody)
	}

	// Queue status reflects 1 active for customer
	stRes := app.do(http.MethodGet, base+"/queue/status", customerToken, nil, nil)
	if stRes.Code != http.StatusOK {
		t.Fatalf("queue status %d", stRes.Code)
	}
	var st QueueStatus
	_ = json.Unmarshal(stRes.Body.Bytes(), &st)
	if st.UserPending != 1 || st.Active != 1 {
		t.Fatalf("unexpected queue status: %+v", st)
	}

	// 2nd distinct question waits in queue and expires after 60ms -> 408 QUEUE_EXPIRED with user message interpolated
	expRes := app.chat(customerToken, map[string]any{"messages": []any{userMessage("Câu hỏi quá hạn")}}, nil)
	if expRes.Code != http.StatusRequestTimeout {
		t.Fatalf("expected 408 QUEUE_EXPIRED, got %d: %s", expRes.Code, expRes.Body.String())
	}
	if !strings.Contains(expRes.Body.String(), "Câu hỏi quá hạn") || !strings.Contains(expRes.Body.String(), "QUEUE_EXPIRED") {
		t.Fatalf("unexpected expired body: %s", expRes.Body.String())
	}

	close(releaseLLM)
	if code := <-done1; code != http.StatusOK {
		t.Fatalf("expected first chat 200, got %d", code)
	}
}
