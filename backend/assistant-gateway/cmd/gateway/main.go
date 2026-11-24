// Command gateway is the Assistant Gateway (detailed-spec 6): the thin backend in front of the chat model.
//
//	gateway                       serve (settings: config.json, .env, ~/.config/retail-care/assistant-gateway/config.json)
//	gateway prompt ROLE LEVEL     print the system prompt the model gets, as JSON with the prompt and KB versions
package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"retailcare/assistant-gateway/internal/gateway"
)

const (
	title = "ASSISTANT GATEWAY KHÔNG KHỞI ĐỘNG ĐƯỢC"
	hint  = "Sửa config.json / .env / ~/.config/retail-care/assistant-gateway/config.json / kb rồi chạy lại."
)

type booted struct {
	config  *gateway.Config
	kb      *gateway.KnowledgeBase
	prompts *gateway.PromptBuilder
	tools   []gateway.ContractTool
}

// boot checks that settings and secrets, the KB, the prompt files and the tool contract are all valid before anything
// starts.
func boot() (*booted, error) {
	// Secrets come from .env: read it here in dev; in Docker compose passes the same file as env_file.
	if _, err := os.Stat(".env"); err == nil {
		if err := gateway.LoadEnvFile(".env"); err != nil {
			return nil, err
		}
	}
	file, err := gateway.ReadConfigFile()
	if err != nil {
		return nil, err
	}
	user, err := gateway.ReadUserConfigFile()
	if err != nil {
		return nil, err
	}
	config, err := gateway.LoadConfig(gateway.Environ(), file, user)
	if err != nil {
		return nil, err
	}
	kb, err := gateway.LoadKnowledgeBase(config.KBDir)
	if err != nil {
		return nil, err
	}
	prompts := gateway.NewPromptBuilder(config.PromptsDir, config.PromptVersion, kb, config.Rag.PromptBudgetTokens)
	// Fail at startup, not on the first request, if a prompt file is missing.
	for _, role := range gateway.Roles {
		if _, err := prompts.Build(role, gateway.LevelMVP, nil); err != nil {
			return nil, &gateway.ConfigError{Problems: []string{
				fmt.Sprintf("thiếu file prompt trong %s/%s: %v", config.PromptsDir, config.PromptVersion, err)}}
		}
	}
	tools, err := gateway.LoadToolContract(config.ToolsFile)
	if err != nil {
		return nil, err
	}
	return &booted{config: config, kb: kb, prompts: prompts, tools: tools}, nil
}

func ragRoles(prompts *gateway.PromptBuilder) []gateway.UserRole {
	roles := []gateway.UserRole{}
	for _, role := range gateway.Roles {
		if prompts.UsesRag(role) {
			roles = append(roles, role)
		}
	}
	return roles
}

// printPrompt prints the system prompt of a role and level (no retrieval), for the eval and for debugging.
func printPrompt(b *booted, role, level string) {
	system, err := b.prompts.Build(gateway.UserRole(role), gateway.FeatureLevel(level), nil)
	if err != nil {
		gateway.ExitWithConfigError(title, err, hint)
	}
	fmt.Println(string(gateway.Marshal(map[string]string{
		"system": system, "prompt_version": b.prompts.Version, "kb_version": b.prompts.KbVersion(), "model": b.config.LLM.Model,
	})))
}

func main() {
	b, err := boot()
	if err != nil {
		gateway.ExitWithConfigError(title, err, hint)
	}
	if len(os.Args) > 1 {
		if len(os.Args) != 4 || os.Args[1] != "prompt" {
			fmt.Fprintln(os.Stderr, "usage: gateway [prompt TECHNICIAN|CUSTOMER OFF|MVP|GOAL_R|GOAL]")
			os.Exit(1)
		}
		printPrompt(b, os.Args[2], os.Args[3])
		return
	}
	config := b.config
	now := func() int64 { return time.Now().UnixMilli() }
	client := &http.Client{}
	ctx := context.Background()

	embed := func(ctx context.Context, inputs []string) ([][]float64, error) {
		return gateway.Embed(ctx, client, config.Embed, inputs)
	}
	cache := gateway.NewEmbeddingCache(filepath.Join(config.DataDir, "embedding-cache.json"), config.Embed.Model)
	retriever := gateway.NewKbRetriever(b.kb.Docs, embed, config.Rag, now, cache)
	if len(ragRoles(b.prompts)) > 0 {
		go retriever.Warm(ctx)
	}
	store, err := gateway.NewInteractionStore(config.DataDir, config.LogHashSecret, config.RetentionDays, time.Now)
	if err != nil {
		gateway.ExitWithConfigError(title, err, hint)
	}

	// Reindex without restart: `docker kill -s HUP <container>` (detailed-spec 4.2).
	reload := make(chan os.Signal, 1)
	signal.Notify(reload, syscall.SIGHUP)
	go func() {
		for range reload {
			next, err := gateway.LoadKnowledgeBase(config.KBDir)
			if err != nil {
				// A broken edit must not take the Gateway down: keep serving the previous KB.
				problems := []string{err.Error()}
				var configErr *gateway.ConfigError
				if errors.As(err, &configErr) {
					problems = configErr.Problems
				}
				fmt.Fprintf(os.Stderr, "\n%s\n\n", gateway.FormatConfigError("KB MỚI KHÔNG HỢP LỆ, VẪN DÙNG KB CŨ", problems,
					"Sửa kb rồi gửi lại SIGHUP.", gateway.StderrIsTerminal()))
				continue
			}
			b.prompts.Reload(next)
			retriever.Reload(next.Docs)
			if len(ragRoles(b.prompts)) > 0 {
				go retriever.Warm(ctx)
			}
			log.Printf("[kb] reloaded %d documents, version %s; retrieval for %v", len(next.Docs), next.Version, ragRoles(b.prompts))
		}
	}()

	purge := func() {
		if removed, err := store.PurgeExpired(); err != nil {
			log.Printf("[store] purge failed: %v", err)
		} else if removed > 0 {
			log.Printf("[store] purged %d expired log files", removed)
		}
	}
	purge()
	go func() {
		for range time.Tick(24 * time.Hour) {
			purge()
		}
	}()

	health := gateway.NewLlmHealth(config.LLM, config.Health, config.FallbackLLM != nil, client, now)
	health.Start(ctx)

	handler := gateway.NewHandler(gateway.Deps{
		Config: config, Prompts: b.prompts, Store: store, Tools: b.tools, Retriever: retriever, Health: health, Client: client, Now: now,
	})
	log.Printf("[gateway] listening on :%d; kb %d docs (%s); %d tools; levels %v; retrieval for %v",
		config.Port, len(b.kb.Docs), b.kb.Version, len(b.tools), config.FeatureLevel, ragRoles(b.prompts))
	if err := http.ListenAndServe(fmt.Sprintf(":%d", config.Port), handler); err != nil {
		log.Fatal(err)
	}
}
