package gateway

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

type consentRecord struct {
	Granted       bool   `json:"granted"`
	NoticeVersion string `json:"noticeVersion"`
	UpdatedAt     string `json:"updatedAt"`
}

// InteractionStore is the interaction log for fine-tuning (detailed-spec 7): daily JSONL files under dataDir, purged
// after retentionDays. Raw user ids and tokens are never written: users are identified by a keyed hash.
type InteractionStore struct {
	mu                sync.Mutex
	dir               string
	data              DataConfig
	hashSecret        string
	retentionDays     int
	now               func() time.Time
	consentFile       string
	consent           map[string]consentRecord
	seenConversations map[string]bool
	activeSessions    map[string]string
}

// NewInteractionStore opens the data dir (data.Dir) and the stored consent.
func NewInteractionStore(data DataConfig, hashSecret string, retentionDays int, now func() time.Time) (*InteractionStore, error) {
	if err := os.MkdirAll(data.Dir, 0o755); err != nil {
		return nil, err
	}
	store := &InteractionStore{dir: data.Dir, data: data, hashSecret: hashSecret, retentionDays: retentionDays, now: now,
		consentFile: filepath.Join(data.Dir, data.ConsentFile), consent: map[string]consentRecord{},
		seenConversations: map[string]bool{}, activeSessions: map[string]string{}}
	if text, err := os.ReadFile(store.consentFile); err == nil {
		if err := json.Unmarshal(text, &store.consent); err != nil {
			return nil, fmt.Errorf("%s: %w", store.consentFile, err)
		}
	}
	return store, nil
}

// timestamp formats a time with data.timestampLayout, in UTC.
func (s *InteractionStore) timestamp(at time.Time) string {
	return at.UTC().Format(s.data.TimestampLayout)
}

// UserRef is the keyed hash that identifies a user in logs: HMAC-SHA256 of the user id, hex, first `chars` characters.
func UserRef(hashSecret, userID string, chars int) string {
	mac := hmac.New(sha256.New, []byte(hashSecret))
	mac.Write([]byte(userID))
	return hex.EncodeToString(mac.Sum(nil))[:chars]
}

// UserRef is the hash of a user id with this store's secret.
func (s *InteractionStore) UserRef(userID int) string {
	return UserRef(s.hashSecret, strconv.Itoa(userID), s.data.UserRefChars)
}

// GetConsent is true, false or nil (never asked).
func (s *InteractionStore) GetConsent(userRef string) *bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	record, ok := s.consent[userRef]
	if !ok {
		return nil
	}
	granted := record.Granted
	return &granted
}

// GetConsentVersion returns the notice version the user consented to, or "" if unknown.
func (s *InteractionStore) GetConsentVersion(userRef string) string {
	s.mu.Lock()
	defer s.mu.Unlock()
	record, ok := s.consent[userRef]
	if !ok {
		return ""
	}
	return record.NoticeVersion
}

// SetConsent stores a user's decision.
func (s *InteractionStore) SetConsent(userRef string, granted bool, noticeVersion string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.consent[userRef] = consentRecord{Granted: granted, NoticeVersion: noticeVersion, UpdatedAt: s.timestamp(s.now())}
	data, err := json.MarshalIndent(s.consent, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(s.consentFile, data, 0o644)
}

// LogConversation writes the start of a conversation once; content logs are written only for users who agreed, the
// caller passes the decision.
func (s *InteractionStore) LogConversation(conversationID, userRef, role, featureLevel string) {
	s.mu.Lock()
	seen := s.seenConversations[conversationID]
	s.seenConversations[conversationID] = true
	s.mu.Unlock()
	if !seen {
		s.append(s.data.Streams.Conversations, map[string]any{"conversation_id": conversationID, "user_ref": userRef, "role": role,
			"feature_level": featureLevel, "started_at": s.timestamp(s.now())})
	}
}

// LogLlmCall writes one LLM call with its content.
func (s *InteractionStore) LogLlmCall(record map[string]any) {
	s.append(s.data.Streams.LlmCalls, record)
}

// LogEvent writes one client quality signal.
func (s *InteractionStore) LogEvent(record map[string]any) { s.append(s.data.Streams.Events, record) }

// LogOps writes operational metrics without content; always written.
func (s *InteractionStore) LogOps(record map[string]any) { s.append(s.data.Streams.Ops, record) }

var datedLog = regexp.MustCompile(`-(\d{4}-\d{2}-\d{2})\.jsonl$`)

// PurgeExpired deletes daily logs older than retentionDays.
func (s *InteractionStore) PurgeExpired() (int, error) {
	cutoff := s.now().Add(-time.Duration(s.retentionDays) * 24 * time.Hour)
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return 0, err
	}
	removed := 0
	for _, entry := range entries {
		match := datedLog.FindStringSubmatch(entry.Name())
		if match == nil {
			continue
		}
		day, err := time.Parse("2006-01-02", match[1])
		if err == nil && day.Before(cutoff) {
			if err := os.Remove(filepath.Join(s.dir, entry.Name())); err != nil {
				return removed, err
			}
			removed++
		}
	}
	if sessEntries, err := os.ReadDir(sessionsDir(s.data)); err == nil {
		for _, entry := range sessEntries {
			if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".json") {
				continue
			}
			full := filepath.Join(sessionsDir(s.data), entry.Name())
			sf, err := readSessionFile(full)
			if err != nil {
				continue
			}
			if lastAt, err := time.Parse(time.RFC3339Nano, sf.LastTurnAt); err == nil && lastAt.Before(cutoff) {
				if err := os.Remove(full); err != nil {
					return removed, err
				}
				removed++
			}
		}
	}
	return removed, nil
}

func (s *InteractionStore) append(stream string, record map[string]any) {
	at := s.now()
	line := maps.Clone(record)
	line["at"] = s.timestamp(at)
	file := filepath.Join(s.dir, fmt.Sprintf("%s-%s.jsonl", stream, at.UTC().Format("2006-01-02")))
	s.mu.Lock()
	defer s.mu.Unlock()
	handle, err := os.OpenFile(file, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
	if err != nil {
		log.Printf("[store] cannot write %s: %v", stream, err)
		return
	}
	defer handle.Close()
	if _, err := handle.WriteString(MarshalLine(line)); err != nil {
		log.Printf("[store] cannot write %s: %v", stream, err)
	}
}
