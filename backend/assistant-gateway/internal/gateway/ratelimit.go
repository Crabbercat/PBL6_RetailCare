package gateway

import "sync"

// RateLimiter is a sliding window per key, in memory (one Gateway instance).
type RateLimiter struct {
	mu       sync.Mutex
	requests int
	windowMs int64
	now      func() int64
	hits     map[string][]int64
}

// NewRateLimiter allows `requests` hits per key within windowMs; 0 requests means no limit, now returns milliseconds.
func NewRateLimiter(requests, windowMs int, now func() int64) *RateLimiter {
	return &RateLimiter{requests: requests, windowMs: int64(windowMs), now: now, hits: map[string][]int64{}}
}

// Allow records a hit and returns false when the key is over the limit.
func (l *RateLimiter) Allow(key string) bool {
	if l.requests == 0 {
		return true
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	since := l.now() - l.windowMs
	recent := []int64{}
	for _, at := range l.hits[key] {
		if at > since {
			recent = append(recent, at)
		}
	}
	if len(recent) >= l.requests {
		l.hits[key] = recent
		return false
	}
	l.hits[key] = append(recent, l.now())
	return true
}
