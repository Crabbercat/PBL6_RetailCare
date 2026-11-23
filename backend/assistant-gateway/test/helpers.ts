import { createHmac } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, type Retriever } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { loadKnowledgeBase } from '../src/kb.js';
import { PromptBuilder } from '../src/prompt.js';
import { InteractionStore } from '../src/store.js';
import { loadToolContract } from '../src/tools.js';

export const SECRET = 'test-secret';

export function signToken(claims: Record<string, unknown>, secret = SECRET, alg = 'HS256'): string {
  const enc = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const head = enc({ alg, typ: 'JWT' });
  const body = enc(claims);
  const sig = createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}

export function accessToken(userId: number, roleId: number, expInSeconds = 600): string {
  return signToken({ sub: String(userId), role_id: roleId, type: 'access', exp: Math.floor(Date.now() / 1000) + expInSeconds });
}

export function ndjson(lines: unknown[]): string {
  return lines.map((line) => `${JSON.stringify(line)}\n`).join('');
}

export interface FakeLlmCall {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
  signal?: AbortSignal | null;
}

/** fetch stub standing in for Modal/Ollama. */
export function fakeLlm(respond: (call: FakeLlmCall) => Response | Promise<Response>) {
  const calls: FakeLlmCall[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
    const call = { url, headers, body, signal: init?.signal };
    calls.push(call);
    return respond(call);
  }) as typeof fetch;
  return { calls, fetchImpl };
}

export function okStream(text = 'Xin chào') {
  return new Response(ndjson([
    { message: { role: 'assistant', content: text }, done: false },
    { message: { role: 'assistant', content: '' }, done: true, prompt_eval_count: 10, eval_count: 3 },
  ]), { status: 200, headers: { 'Content-Type': 'application/x-ndjson' } });
}

export const CONTRACT_PATH = join(import.meta.dirname, '..', 'contract', 'tools.json');
export const CONFIG_PATH = join(import.meta.dirname, '..', 'config.json');
export const fileConfig = () => JSON.parse(readFileSync(CONFIG_PATH, 'utf8')) as Record<string, unknown>;
/** Stands in for ~/.config/retail-care/assistant-gateway/config.json: tests never read the real one. */
export const userConfig = () => ({ llm: { baseUrl: 'http://localhost:11434', apiKey: null } }) as Record<string, unknown>;

/** App built from the repo config.json with top-level `overrides`, a temp data dir and test secrets. */
export function buildApp(overrides: Record<string, unknown> = {}, fetchImpl?: typeof fetch, retriever?: Retriever) {
  const dataDir = mkdtempSync(join(tmpdir(), 'assistant-gw-'));
  const config = loadConfig(
    { JWT_SECRET: SECRET, LOG_HASH_SECRET: 'hash-secret', LLM_BASE_URL: 'https://modal.example', LLM_API_KEY: 'llm-key' },
    {
      ...fileConfig(),
      dataDir,
      kbDir: join(import.meta.dirname, '..', 'kb'),
      promptsDir: join(import.meta.dirname, '..', 'prompts'),
      toolsFile: CONTRACT_PATH,
      ...overrides,
    },
    userConfig(),
  );
  const prompts = new PromptBuilder(config.promptsDir, config.promptVersion, loadKnowledgeBase(config.kbDir),
    config.rag.promptBudgetTokens);
  const store = new InteractionStore(config.dataDir, config.logHashSecret, config.retentionDays);
  const tools = loadToolContract(config.toolsFile);
  return { app: createApp({ config, prompts, store, tools, retriever, fetchImpl }), store, config, dataDir, prompts };
}
