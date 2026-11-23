import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { ConfigError, exitWithConfigError, formatConfigError } from './configError.js';
import { loadKnowledgeBase } from './kb.js';
import { LlmHealth } from './health.js';
import { embed } from './llm.js';
import { PromptBuilder } from './prompt.js';
import { EmbeddingCache, KbRetriever } from './rag.js';
import { InteractionStore } from './store.js';
import { loadToolContract } from './tools.js';

const TITLE = 'ASSISTANT GATEWAY KHÔNG KHỞI ĐỘNG ĐƯỢC';
const HINT = 'Sửa config.json / .env / ~/.config/retail-care/assistant-gateway/config.json / kb rồi chạy lại.';

/** Settings and secrets, the KB and the prompt files must all be valid before anything starts. */
function boot() {
  // Secrets come from .env: read it here in dev; in Docker compose passes the same file as env_file.
  if (existsSync('.env')) process.loadEnvFile('.env');
  const config = loadConfig();
  const kb = loadKnowledgeBase(config.kbDir);
  const prompts = new PromptBuilder(config.promptsDir, config.promptVersion, kb, config.rag.promptBudgetTokens);
  try {
    // Fail at startup, not on the first request, if a prompt file is missing.
    prompts.build('TECHNICIAN', 'MVP');
    prompts.build('CUSTOMER', 'MVP');
  } catch (error) {
    throw new ConfigError([`thiếu file prompt trong ${config.promptsDir}/${config.promptVersion}: ${(error as Error).message}`]);
  }
  return { config, kb, prompts, tools: loadToolContract(config.toolsFile) };
}

let booted: ReturnType<typeof boot>;
try {
  booted = boot();
} catch (error) {
  exitWithConfigError(TITLE, error, HINT);
}
const { config, kb, prompts, tools } = booted;
const retriever = new KbRetriever(kb.docs, (inputs) => embed(config.embed, inputs), config.rag, Date.now,
  new EmbeddingCache(join(config.dataDir, 'embedding-cache.json'), config.embed.model));
const ragRoles = () => (['TECHNICIAN', 'CUSTOMER'] as const).filter((role) => prompts.usesRag(role));
if (ragRoles().length) void retriever.warm();
const store = new InteractionStore(config.dataDir, config.logHashSecret, config.retentionDays);

// Reindex without restart: `docker kill -s HUP <container>` (detailed-spec 4.2).
process.on('SIGHUP', () => {
  let next: ReturnType<typeof loadKnowledgeBase>;
  try {
    next = loadKnowledgeBase(config.kbDir);
  } catch (error) {
    // A broken edit must not take the Gateway down: keep serving the previous KB.
    const problems = error instanceof ConfigError ? error.problems : [String(error)];
    process.stderr.write(`\n${formatConfigError('KB MỚI KHÔNG HỢP LỆ, VẪN DÙNG KB CŨ', problems, 'Sửa kb rồi gửi lại SIGHUP.')}\n\n`);
    return;
  }
  prompts.reload(next);
  retriever.reload(next.docs);
  if (ragRoles().length) void retriever.warm();
  console.log(`[kb] reloaded ${next.docs.length} documents, version ${next.version}; retrieval for`, ragRoles());
});

const purge = () => store.purgeExpired()
  .then((removed) => removed && console.log(`[store] purged ${removed} expired log files`))
  .catch((error: unknown) => console.error('[store] purge failed', error));
void purge();
setInterval(purge, 24 * 60 * 60 * 1000).unref();

const health = new LlmHealth(config.llm, config.health, Boolean(config.fallbackLlm));
health.start();

serve({ fetch: createApp({ config, prompts, store, tools, retriever, health }).fetch, port: config.port }, (info) => {
  console.log(`[gateway] listening on :${info.port}; kb ${kb.docs.length} docs (${kb.version}); ${tools.length} tools; levels`, config.featureLevel,
    '; retrieval for', ragRoles());
});
