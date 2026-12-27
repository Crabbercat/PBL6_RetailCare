package gateway

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"strings"
	"sync"
	"time"
)

var (
	ErrQueueDuplicate = errors.New("duplicate request already in queue")
	ErrQueueUserLimit = errors.New("user has reached max concurrent/queued requests")
	ErrQueueFull      = errors.New("request queue is at max capacity")
	ErrQueueExpired   = errors.New("request expired in queue")
)

// QueueConfig holds the request queue limits from config.json.
type QueueConfig struct {
	Concurrency        int
	MaxCapacity        int
	MaxPerUser         int
	ResumeBelowPerUser int
	MaxWaitMs          int
}

// QueueStatus is returned by GET /api/assistant/v1/queue/status for frontend send-button gating.
type QueueStatus struct {
	UserPending        int  `json:"user_pending"`
	QueueSize          int  `json:"queue_size"`
	Active             int  `json:"active"`
	MaxCapacity        int  `json:"max_capacity"`
	MaxPerUser         int  `json:"max_per_user"`
	ResumeBelowPerUser int  `json:"resume_below_per_user"`
	UserBlocked        bool `json:"user_blocked"`
	QueueFull          bool `json:"queue_full"`
}

type queueItem struct {
	sentAt   time.Time
	userRef  string
	dedupKey string
	ready    chan error
}

// RequestQueue bounds concurrent upstream LLM calls, deduplicates identical in-flight/pending requests,
// limits pending+active requests per user, caps total queue size, and expires stale items past MaxWaitMs.
type RequestQueue struct {
	mu      sync.Mutex
	cfg     QueueConfig
	now     func() time.Time
	active  int
	pending []*queueItem
	byUser  map[string]int
	dedup   map[string]struct{}
}

// NewRequestQueue creates a RequestQueue with the given config and clock.
func NewRequestQueue(cfg QueueConfig, now func() time.Time) *RequestQueue {
	if now == nil {
		now = time.Now
	}
	return &RequestQueue{
		cfg:    cfg,
		now:    now,
		byUser: map[string]int{},
		dedup:  map[string]struct{}{},
	}
}

// DedupKey hashes user_ref + conversation_id + last message role + normalized content to detect duplicate submissions.
func DedupKey(userRef, conversationID, role, content string) string {
	normalized := strings.ToLower(strings.Join(strings.Fields(content), " "))
	sum := sha256.Sum256([]byte(userRef + "\x00" + conversationID + "\x00" + role + "\x00" + normalized))
	return hex.EncodeToString(sum[:])
}

// Acquire reserves a worker slot or waits in FIFO order until a slot is free, ctx cancels, or MaxWaitMs elapses.
// Tool follow-up turns bypass per-user and dedup rejection so an in-progress tool loop never deadlocks.
func (q *RequestQueue) Acquire(ctx context.Context, userRef, dedupKey string, isToolFollowUp bool) (func(), int64, error) {
	q.mu.Lock()
	q.evictExpiredLocked()

	if !isToolFollowUp {
		if dedupKey != "" {
			if _, exists := q.dedup[dedupKey]; exists {
				q.mu.Unlock()
				return nil, 0, ErrQueueDuplicate
			}
		}
		if q.byUser[userRef] >= q.cfg.MaxPerUser {
			q.mu.Unlock()
			return nil, 0, ErrQueueUserLimit
		}
		if len(q.pending) >= q.cfg.MaxCapacity {
			q.mu.Unlock()
			return nil, 0, ErrQueueFull
		}
	}

	sentAt := q.now()
	if q.active < q.cfg.Concurrency && len(q.pending) == 0 {
		q.active++
		q.byUser[userRef]++
		if dedupKey != "" && !isToolFollowUp {
			q.dedup[dedupKey] = struct{}{}
		}
		q.mu.Unlock()
		return q.makeRelease(userRef, dedupKey, isToolFollowUp), 0, nil
	}

	item := &queueItem{
		sentAt:   sentAt,
		userRef:  userRef,
		dedupKey: dedupKey,
		ready:    make(chan error, 1),
	}
	if isToolFollowUp {
		item.dedupKey = ""
	}
	q.pending = append(q.pending, item)
	q.byUser[userRef]++
	if item.dedupKey != "" {
		q.dedup[item.dedupKey] = struct{}{}
	}
	q.mu.Unlock()

	timer := time.NewTimer(time.Duration(q.cfg.MaxWaitMs) * time.Millisecond)
	defer timer.Stop()

	select {
	case err := <-item.ready:
		waitMs := max(q.now().Sub(sentAt).Milliseconds(), 0)
		if err != nil {
			return nil, waitMs, err
		}
		return q.makeRelease(userRef, item.dedupKey, isToolFollowUp), waitMs, nil
	case <-timer.C:
		q.mu.Lock()
		removed := q.removePendingLocked(item)
		q.mu.Unlock()
		if !removed {
			// Already dispatched right as timer fired.
			if err := <-item.ready; err == nil {
				q.makeRelease(userRef, item.dedupKey, isToolFollowUp)()
			}
		}
		return nil, max(q.now().Sub(sentAt).Milliseconds(), 0), ErrQueueExpired
	case <-ctx.Done():
		q.mu.Lock()
		removed := q.removePendingLocked(item)
		q.mu.Unlock()
		if !removed {
			if err := <-item.ready; err == nil {
				q.makeRelease(userRef, item.dedupKey, isToolFollowUp)()
			}
		}
		return nil, max(q.now().Sub(sentAt).Milliseconds(), 0), ctx.Err()
	}
}

func (q *RequestQueue) makeRelease(userRef, dedupKey string, isToolFollowUp bool) func() {
	var once sync.Once
	return func() {
		once.Do(func() {
			q.mu.Lock()
			defer q.mu.Unlock()
			q.active--
			q.decUserLocked(userRef)
			if dedupKey != "" && !isToolFollowUp {
				delete(q.dedup, dedupKey)
			}
			q.dispatchNextLocked()
		})
	}
}

func (q *RequestQueue) decUserLocked(userRef string) {
	if q.byUser[userRef] <= 1 {
		delete(q.byUser, userRef)
	} else {
		q.byUser[userRef]--
	}
}

func (q *RequestQueue) removePendingLocked(target *queueItem) bool {
	for i, item := range q.pending {
		if item == target {
			q.pending = append(q.pending[:i], q.pending[i+1:]...)
			q.decUserLocked(item.userRef)
			if item.dedupKey != "" {
				delete(q.dedup, item.dedupKey)
			}
			return true
		}
	}
	return false
}

func (q *RequestQueue) evictExpiredLocked() {
	maxWait := time.Duration(q.cfg.MaxWaitMs) * time.Millisecond
	now := q.now()
	kept := q.pending[:0]
	for _, item := range q.pending {
		if now.Sub(item.sentAt) > maxWait {
			q.decUserLocked(item.userRef)
			if item.dedupKey != "" {
				delete(q.dedup, item.dedupKey)
			}
			item.ready <- ErrQueueExpired
			continue
		}
		kept = append(kept, item)
	}
	q.pending = kept
}

func (q *RequestQueue) dispatchNextLocked() {
	q.evictExpiredLocked()
	for q.active < q.cfg.Concurrency && len(q.pending) > 0 {
		next := q.pending[0]
		q.pending = q.pending[1:]
		q.active++
		next.ready <- nil
	}
}

// Status reports current queue occupancy for a given user_ref.
func (q *RequestQueue) Status(userRef string) QueueStatus {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.evictExpiredLocked()
	pending := q.byUser[userRef]
	return QueueStatus{
		UserPending:        pending,
		QueueSize:          len(q.pending),
		Active:             q.active,
		MaxCapacity:        q.cfg.MaxCapacity,
		MaxPerUser:         q.cfg.MaxPerUser,
		ResumeBelowPerUser: q.cfg.ResumeBelowPerUser,
		UserBlocked:        pending >= q.cfg.MaxPerUser,
		QueueFull:          len(q.pending) >= q.cfg.MaxCapacity,
	}
}
