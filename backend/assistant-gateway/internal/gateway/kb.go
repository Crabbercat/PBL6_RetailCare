package gateway

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

// Audience says who may read a KB document.
type Audience string

// KbDoc is one published KB document.
type KbDoc struct {
	Path     string
	Title    string
	Audience Audience
	Body     string
}

// KnowledgeBase is every loaded document and a short hash of them, logged with each LLM call.
type KnowledgeBase struct {
	Docs    []KbDoc
	Version string
}

var (
	frontMatter   = regexp.MustCompile(`^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$`)
	lineBreak     = regexp.MustCompile(`\r?\n`)
	inlineComment = regexp.MustCompile(`\s+#.*$`)
	audiences     = []string{"CUSTOMER", "TECHNICIAN", "ALL"}
	statuses      = []string{"EMPTY", "DRAFT", "PUBLISHED"}
)

func parseFrontMatter(text string) (map[string]string, string) {
	match := frontMatter.FindStringSubmatch(text)
	if match == nil {
		return map[string]string{}, text
	}
	meta := map[string]string{}
	for _, line := range lineBreak.Split(match[1], -1) {
		key, value, found := strings.Cut(line, ":")
		if !found {
			continue
		}
		key = strings.TrimSpace(key)
		value = strings.TrimSpace(inlineComment.ReplaceAllString(value, ""))
		if key != "" {
			meta[key] = value
		}
	}
	return meta, match[2]
}

func listMarkdown(dir string) ([]string, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	var files []string
	for _, entry := range entries { // os.ReadDir sorts by name
		path := filepath.Join(dir, entry.Name())
		if entry.IsDir() {
			nested, err := listMarkdown(path)
			if err != nil {
				return nil, err
			}
			files = append(files, nested...)
		} else if strings.HasSuffix(entry.Name(), ".md") {
			files = append(files, path)
		}
	}
	return files, nil
}

// LoadKnowledgeBase loads every KB file that has content. Files with `status: EMPTY` or an empty body are skipped
// silently (detailed-spec 4.2), so adding content needs no code change. `title`, `audience` and `status` are required
// in the front-matter: a missing audience must never quietly show a technician document to customers.
func LoadKnowledgeBase(dir string, versionChars int) (*KnowledgeBase, error) {
	files, err := listMarkdown(dir)
	if err != nil {
		return nil, newConfigError(fmt.Sprintf(`không đọc được thư mục KB "%s" (kbDir trong config.json)`, dir))
	}
	hash := sha256.New()
	var docs []KbDoc
	var problems []string
	for _, path := range files {
		text, err := os.ReadFile(path)
		if err != nil {
			return nil, err
		}
		meta, body := parseFrontMatter(string(text))
		relative, _ := filepath.Rel(dir, path)
		relative = filepath.ToSlash(relative)
		name := dir + "/" + relative
		status := strings.ToUpper(meta["status"])
		audience := strings.ToUpper(meta["audience"])
		if meta["title"] == "" {
			problems = append(problems, fmt.Sprintf(`%s: thiếu "title" trong front-matter`, name))
		}
		validAudience := slices.Contains(audiences, audience)
		if !validAudience {
			problems = append(problems, fmt.Sprintf(`%s: "audience" phải là %s`, name, strings.Join(audiences, " | ")))
		}
		if !slices.Contains(statuses, status) {
			problems = append(problems, fmt.Sprintf(`%s: "status" phải là %s`, name, strings.Join(statuses, " | ")))
		}
		if status == "EMPTY" || strings.TrimSpace(body) == "" || meta["title"] == "" || !validAudience {
			continue
		}
		doc := KbDoc{Path: relative, Title: meta["title"], Audience: Audience(audience), Body: strings.TrimSpace(body)}
		hash.Write([]byte(doc.Path + "\x00" + doc.Body + "\x00"))
		docs = append(docs, doc)
	}
	if len(problems) > 0 {
		return nil, &ConfigError{Problems: problems}
	}
	return &KnowledgeBase{Docs: docs, Version: hex.EncodeToString(hash.Sum(nil))[:versionChars]}, nil
}

// DocsFor returns the documents a role may read.
func DocsFor(kb *KnowledgeBase, role UserRole) []KbDoc {
	var docs []KbDoc
	for _, doc := range kb.Docs {
		if doc.Audience == "ALL" || string(doc.Audience) == string(role) {
			docs = append(docs, doc)
		}
	}
	return docs
}
