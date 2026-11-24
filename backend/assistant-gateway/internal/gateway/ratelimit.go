package gateway

import "sync"

// RateLimiter is a sliding one-minute window per key, in memory (one Gateway instance).
type RateLimiter struct {
	mu        sync.Mutex
	perMinute int
	now       func() int64
	hits      map[string][]int64
}

// NewRateLimiter creates a limiter; 0 means no limit, now returns milliseconds.
func NewRateLimiter(perMinute int, now func() int64) *RateLimiter {
	return &RateLimiter{perMinute: perMinute, now: now, hits: map[string][]int64{}}
}

// Allow records a hit and returns false when the key is over the limit.
func (l *RateLimiter) Allow(key string) bool {
	if l.perMinute == 0 {
		return true
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	since := l.now() - 60_000
	recent := []int64{}
	for _, at := range l.hits[key] {
		if at > since {
			recent = append(recent, at)
		}
	}
	if len(recent) >= l.perMinute {
		l.hits[key] = recent
		return false
	}
	l.hits[key] = append(recent, l.now())
	return true
}
