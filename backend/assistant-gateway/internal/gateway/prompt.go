package gateway

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
)

// PromptTexts are the short texts of a prompt version (prompts/<version>/texts.json).
type PromptTexts struct {
	KbHeader string `json:"kbHeader"`
	// One KB document in the prompt; {title} and {body} are filled in.
	KbDocument string `json:"kbDocument"`
	KbEmpty    string `json:"kbEmpty"`
	KbNoMatch  string `json:"kbNoMatch"`
	LeakGuard  struct {
		// The secret rules run from RulesStart to RulesEnd in the system prompt.
		RulesStart string `json:"rulesStart"`
		RulesEnd   string `json:"rulesEnd"`
		Refusal    string `json:"refusal"`
	} `json:"leakGuard"`
	Errors struct {
		InvalidToken    string `json:"invalidToken"`
		RoleUnsupported string `json:"roleUnsupported"`
		Disabled        string `json:"disabled"`
		RateLimited     string `json:"rateLimited"`
		Unavailable     string `json:"unavailable"`
	} `json:"errors"`
	Queue struct {
		UserLimit string `json:"userLimit"`
		Full      string `json:"full"`
		Expired   string `json:"expired"`
	} `json:"queue"`
}

// levelFiles: the tool rules of each feature level, in prompts/<version>/. Levels with read tools also get
// tools-read.md.
var levelFiles = map[FeatureLevel]string{LevelMVP: "level-mvp.md", LevelGoalR: "level-goal-r.md", LevelGoal: "level-goal.md"}

const readToolsFile = "tools-read.md"

// LoadPromptTexts reads texts.json of a prompt version; every text is required.
func LoadPromptTexts(promptsDir, version string) (PromptTexts, error) {
	path := filepath.Join(promptsDir, version, "texts.json")
	var texts PromptTexts
	text, err := os.ReadFile(path)
	if err != nil {
		return texts, newConfigError(fmt.Sprintf("không tìm thấy %s", path))
	}
	decoder := json.NewDecoder(bytes.NewReader(text))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&texts); err != nil {
		return texts, newConfigError(fmt.Sprintf("%s không hợp lệ: %s", path, err))
	}
	var problems []string
	for name, value := range map[string]string{
		"kbHeader": texts.KbHeader, "kbDocument": texts.KbDocument, "kbEmpty": texts.KbEmpty, "kbNoMatch": texts.KbNoMatch,
		"leakGuard.rulesStart": texts.LeakGuard.RulesStart, "leakGuard.rulesEnd": texts.LeakGuard.RulesEnd,
		"leakGuard.refusal": texts.LeakGuard.Refusal, "errors.invalidToken": texts.Errors.InvalidToken,
		"errors.roleUnsupported": texts.Errors.RoleUnsupported, "errors.disabled": texts.Errors.Disabled,
		"queue.userLimit": texts.Queue.UserLimit, "queue.full": texts.Queue.Full, "queue.expired": texts.Queue.Expired,
		"errors.rateLimited": texts.Errors.RateLimited, "errors.unavailable": texts.Errors.Unavailable,
	} {
		if strings.TrimSpace(value) == "" {
			problems = append(problems, fmt.Sprintf(`%s: thiếu "%s"`, path, name))
		}
	}
	if texts.KbDocument != "" && (!strings.Contains(texts.KbDocument, "{title}") || !strings.Contains(texts.KbDocument, "{body}")) {
		problems = append(problems, fmt.Sprintf(`%s: "kbDocument" phải có {title} và {body}`, path))
	}
	if len(problems) > 0 {
		slices.Sort(problems)
		return texts, &ConfigError{Problems: problems}
	}
	return texts, nil
}

func (t PromptTexts) document(title, body string) string {
	return strings.NewReplacer("{title}", title, "{body}", body).Replace(t.KbDocument)
}

// PromptBuilder builds the system prompt from files only. Same role + level gives the same text, so the prefix stays
// stable and Ollama can reuse its cache (detailed-spec 9.2). A role's KB goes whole into the prompt while it fits the
// budget (MVP-a); past it the role switches to retrieval (MVP-b) and the retrieved chunks come last.
type PromptBuilder struct {
	mu           sync.RWMutex
	promptsDir   string
	Version      string
	Texts        PromptTexts
	kb           *KnowledgeBase
	budgetTokens int
	cache        map[string]string
}

// NewPromptBuilder creates a builder for the prompt files of one version.
func NewPromptBuilder(promptsDir, version string, texts PromptTexts, kb *KnowledgeBase, budgetTokens int) *PromptBuilder {
	return &PromptBuilder{promptsDir: promptsDir, Version: version, Texts: texts, kb: kb, budgetTokens: budgetTokens, cache: map[string]string{}}
}

// Docs are the loaded KB documents.
func (p *PromptBuilder) Docs() []KbDoc {
	p.mu.RLock()
	defer p.mu.RUnlock()
	return p.kb.Docs
}

// KbVersion is the hash of the loaded KB.
func (p *PromptBuilder) KbVersion() string {
	p.mu.RLock()
	defer p.mu.RUnlock()
	return p.kb.Version
}

// UsesRag is true when this role's KB no longer fits the prompt budget.
func (p *PromptBuilder) UsesRag(role UserRole) bool {
	p.mu.RLock()
	defer p.mu.RUnlock()
	return p.usesRag(role)
}

func (p *PromptBuilder) usesRag(role UserRole) bool {
	docs := DocsFor(p.kb, role)
	bodies := make([]string, len(docs))
	for i, doc := range docs {
		bodies[i] = doc.Body
	}
	return EstimateTokens(strings.Join(bodies, "\n\n")) > p.budgetTokens
}

// Reload switches to a new KB.
func (p *PromptBuilder) Reload(kb *KnowledgeBase) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.kb = kb
	p.cache = map[string]string{}
}

// Build returns the system prompt; `retrieved` are the chunks for this turn when the role uses retrieval, ignored
// otherwise.
func (p *PromptBuilder) Build(role UserRole, level FeatureLevel, retrieved []ScoredChunk) (string, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	prefix, err := p.prefix(role, level)
	if err != nil {
		return "", err
	}
	if p.usesRag(role) {
		parts := make([]string, len(retrieved))
		for i, chunk := range retrieved {
			parts[i] = p.Texts.document(chunk.Title, chunk.Text)
		}
		chunks := strings.Join(parts, "\n\n")
		if chunks == "" {
			chunks = p.Texts.KbNoMatch
		}
		return prefix + "\n\n" + chunks, nil
	}
	key := string(role) + ":" + string(level)
	if cached, ok := p.cache[key]; ok {
		return cached, nil
	}
	docs := DocsFor(p.kb, role)
	parts := make([]string, len(docs))
	for i, doc := range docs {
		parts[i] = p.Texts.document(doc.Title, doc.Body)
	}
	body := strings.Join(parts, "\n\n")
	if body == "" {
		body = p.Texts.KbEmpty
	}
	text := prefix + "\n\n" + body
	p.cache[key] = text
	return text, nil
}

func (p *PromptBuilder) prefix(role UserRole, level FeatureLevel) (string, error) {
	key := "prefix:" + string(role) + ":" + string(level)
	if cached, ok := p.cache[key]; ok {
		return cached, nil
	}
	dir := filepath.Join(p.promptsDir, p.Version)
	roleFile := "customer.md"
	if role == Technician {
		roleFile = "technician.md"
	}
	files := []string{"common.md", roleFile}
	if name, ok := levelFiles[level]; ok {
		files = append(files, name)
	}
	if level == LevelGoalR || level == LevelGoal {
		files = append(files, readToolsFile)
	}
	var texts []string
	for _, name := range files {
		text, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil {
			return "", err
		}
		texts = append(texts, strings.TrimSpace(string(text)))
	}
	var parts []string
	for _, part := range append(texts, p.Texts.KbHeader) {
		if part != "" {
			parts = append(parts, part)
		}
	}
	text := strings.Join(parts, "\n\n")
	p.cache[key] = text
	return text, nil
}
