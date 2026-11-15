import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { loadKnowledgeBase } from './kb.js';
import { PromptBuilder } from './prompt.js';
import { InteractionStore } from './store.js';

const config = loadConfig();
const kb = loadKnowledgeBase(config.kbDir);
const prompts = new PromptBuilder(config.promptsDir, config.promptVersion, kb);
// Fail at startup, not on the first request, if a prompt file is missing.
prompts.build('TECHNICIAN', 'MVP');
prompts.build('CUSTOMER', 'MVP');
const store = new InteractionStore(config.dataDir, config.logHashSecret, config.retentionDays);

// Reindex without restart: `docker kill -s HUP <container>` (detailed-spec 4.2).
process.on('SIGHUP', () => {
  const next = loadKnowledgeBase(config.kbDir);
  prompts.reload(next);
  console.log(`[kb] reloaded ${next.docs.length} documents, version ${next.version}`);
});

const purge = () => store.purgeExpired()
  .then((removed) => removed && console.log(`[store] purged ${removed} expired log files`))
  .catch((error: unknown) => console.error('[store] purge failed', error));
void purge();
setInterval(purge, 24 * 60 * 60 * 1000).unref();

serve({ fetch: createApp({ config, prompts, store }).fetch, port: config.port }, (info) => {
  console.log(`[gateway] listening on :${info.port}; kb ${kb.docs.length} docs (${kb.version}); levels`, config.featureLevel);
});
