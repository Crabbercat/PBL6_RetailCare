import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { loadKnowledgeBase } from './kb.js';
import { LlmHealth } from './health.js';
import { embed } from './llm.js';
import { PromptBuilder } from './prompt.js';
import { KbRetriever } from './rag.js';
import { InteractionStore } from './store.js';

const config = loadConfig();
const kb = loadKnowledgeBase(config.kbDir);
const prompts = new PromptBuilder(config.promptsDir, config.promptVersion, kb, config.rag.promptBudgetTokens);
const retriever = new KbRetriever(kb.docs, (inputs) => embed(config.embed, inputs), config.rag);
const ragRoles = () => (['TECHNICIAN', 'CUSTOMER'] as const).filter((role) => prompts.usesRag(role));
if (ragRoles().length) void retriever.warm();
// Fail at startup, not on the first request, if a prompt file is missing.
prompts.build('TECHNICIAN', 'MVP');
prompts.build('CUSTOMER', 'MVP');
const store = new InteractionStore(config.dataDir, config.logHashSecret, config.retentionDays);

// Reindex without restart: `docker kill -s HUP <container>` (detailed-spec 4.2).
process.on('SIGHUP', () => {
  const next = loadKnowledgeBase(config.kbDir);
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

serve({ fetch: createApp({ config, prompts, store, retriever, health }).fetch, port: config.port }, (info) => {
  console.log(`[gateway] listening on :${info.port}; kb ${kb.docs.length} docs (${kb.version}); levels`, config.featureLevel,
    '; retrieval for', ragRoles());
});
