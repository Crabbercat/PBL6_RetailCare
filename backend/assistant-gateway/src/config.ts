import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { UserRole } from './auth.js';
import { ConfigError } from './configError.js';
import type { HealthOptions } from './health.js';

export type FeatureLevel = 'OFF' | 'MVP' | 'GOAL_R' | 'GOAL';
const FEATURE_LEVELS: readonly FeatureLevel[] = ['OFF', 'MVP', 'GOAL_R', 'GOAL'];

export interface LlmTarget {
  baseUrl: string;
  apiKey?: string;
  model: string;
}

export interface GatewayConfig {
  port: number;
  jwtSecret: string;
  logHashSecret: string;
  llm: LlmTarget;
  /** CPU model used when the GPU source fails; MVP only (detailed-spec 9.4.2). */
  fallbackLlm?: LlmTarget;
  /** Embedding model for MVP-b retrieval (detailed-spec 4.3, 9.1). */
  embed: LlmTarget & { timeoutMs: number };
  /** The role's KB goes into the prompt while it fits promptBudgetTokens, otherwise it is retrieved (MVP-b). */
  rag: RagConfig;
  firstByteTimeoutMs: number;
  /** How long the warm-up request may take to load the model (a Modal cold start included). */
  warmUpTimeoutMs: number;
  /** Periodic check of the main model while the assistant is in use (detailed-spec 9.4). */
  health: HealthOptions;
  numCtx: number;
  numPredict: number;
  keepAlive: string;
  /** Sent as Ollama `think`; null in config.json means it is not sent. */
  think?: boolean;
  promptVersion: string;
  promptsDir: string;
  kbDir: string;
  /** The tool contract (contract/tools.json): what the model may call, owned by the Gateway. */
  toolsFile: string;
  dataDir: string;
  featureLevel: Record<UserRole, FeatureLevel>;
  rateLimitPerMinute: number;
  corsOrigins: string[];
  consentNoticeVersion: string;
  retentionDays: number;
  maxMessages: number;
  maxMessageChars: number;
  maxBodyBytes: number;
}

export interface RagConfig {
  promptBudgetTokens: number;
  chunkTokens: number;
  overlapTokens: number;
  topK: number;
  minScore: number;
  /** After the index failed to build (embedding model down), wait this long before trying again. */
  retryMs: number;
}

type Env = Record<string, string | undefined>;
type Json = Record<string, unknown>;

export const CONFIG_FILE = 'config.json';
/** The chat model endpoint of this machine, outside the repo: written by chatbot-api-deploy/<module>/setup.sh|cmd. */
export const USER_CONFIG_FILE = join(homedir(), '.config', 'retail-care', 'assistant-gateway', 'config.json');
export const USER_CONFIG_LABEL = '~/.config/retail-care/assistant-gateway/config.json';

type Leaf = 'str' | 'int' | 'num' | 'json' | 'list';
type Schema = { [key: string]: Leaf | Schema };

/** Every setting of config.json; its env var is the path in UPPER_SNAKE_CASE (llm.baseUrl -> LLM_BASE_URL). */
const SCHEMA: Schema = {
  port: 'int',
  llm: { model: 'str' },
  fallbackLlm: 'json',
  embed: { baseUrl: 'str', model: 'str', timeoutMs: 'int' },
  rag: { promptBudgetTokens: 'int', chunkTokens: 'int', overlapTokens: 'int', topK: 'int', minScore: 'num', retryMs: 'int' },
  health: { intervalMs: 'int', timeoutMs: 'int', activeWindowMs: 'int', retryAfterMs: 'int' },
  firstByteTimeoutMs: 'int', warmUpTimeoutMs: 'int', numCtx: 'int', numPredict: 'int', keepAlive: 'str', think: 'json',
  promptVersion: 'str', promptsDir: 'str', kbDir: 'str', toolsFile: 'str', dataDir: 'str',
  featureLevel: { TECHNICIAN: 'str', CUSTOMER: 'str' },
  rateLimitPerMinute: 'int', corsOrigins: 'list', consentNoticeVersion: 'str', retentionDays: 'int',
  maxMessages: 'int', maxMessageChars: 'int', maxBodyBytes: 'int',
};

export const envName = (path: string[]) => path.map((part) => part.replace(/([a-z0-9])([A-Z])/g, '$1_$2')).join('_').toUpperCase();

/** config.json with every set env var applied on top (env wins); a value env cannot parse is a problem. */
function applyEnv(file: unknown, env: Env, problems: string[]): unknown {
  if (typeof file !== 'object' || file === null || Array.isArray(file)) return file;
  const walk = (node: Json, schema: Schema, path: string[]): Json => {
    const out: Json = { ...node };
    for (const [key, leaf] of Object.entries(schema)) {
      const here = [...path, key];
      if (typeof leaf === 'object') {
        const child = out[key];
        const anySet = Object.keys(env).some((name) => name.startsWith(`${envName(here)}_`) && env[name] !== undefined);
        if (typeof child === 'object' && child !== null && !Array.isArray(child)) out[key] = walk(child as Json, leaf, here);
        else if (child === undefined && anySet) out[key] = walk({}, leaf, here);
        continue;
      }
      const raw = env[envName(here)];
      if (raw === undefined) continue;
      if (leaf === 'str') out[key] = raw;
      else if (leaf === 'int' || leaf === 'num') out[key] = raw.trim() !== '' && Number.isFinite(Number(raw)) ? Number(raw) : raw;
      else if (leaf === 'list') out[key] = raw.split(',').map((item) => item.trim()).filter(Boolean);
      else {
        try { out[key] = JSON.parse(raw); } catch { problems.push(`biến môi trường ${envName(here)}: không phải JSON hợp lệ`); }
      }
    }
    return out;
  };
  return walk(file as Json, SCHEMA, []);
}

/** Reads config.json values and records every problem instead of stopping at the first one. */
class Reader {
  readonly problems: string[] = [];
  /** Objects reported as missing: their keys are not reported again one by one. */
  private readonly absent = new Set<string>();

  missing(where: string, key: string) {
    this.problems.push(`${where}: thiếu ${key}`);
  }

  object(value: unknown, path: string, keys: readonly string[]): Json {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      this.problems.push(value === undefined ? `${CONFIG_FILE}: thiếu "${path}"` : `${CONFIG_FILE}: "${path}" phải là object`);
      this.absent.add(path);
      return {};
    }
    const unknown = Object.keys(value).filter((key) => !keys.includes(key));
    for (const key of unknown) this.problems.push(`${CONFIG_FILE}: khóa lạ "${path ? `${path}.` : ''}${key}"`);
    return value as Json;
  }

  private bad(path: string, what: string, value: unknown) {
    if ([...this.absent].some((parent) => path.startsWith(`${parent}.`))) return;
    this.problems.push(value === undefined ? `${CONFIG_FILE}: thiếu "${path}"` : `${CONFIG_FILE}: "${path}" phải là ${what}`);
  }

  str(json: Json, key: string, prefix = ''): string {
    const value = json[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    this.bad(`${prefix}${key}`, 'chuỗi không rỗng', value);
    return '';
  }

  int(json: Json, key: string, prefix = ''): number {
    const value = json[key];
    if (Number.isInteger(value) && (value as number) >= 0) return value as number;
    this.bad(`${prefix}${key}`, 'số nguyên ≥ 0', value);
    return 0;
  }

  level(json: Json, role: UserRole): FeatureLevel {
    const value = json[role];
    if (FEATURE_LEVELS.includes(value as FeatureLevel)) return value as FeatureLevel;
    this.bad(`featureLevel.${role}`, FEATURE_LEVELS.join(' | '), value);
    return 'OFF';
  }

  target(value: unknown, path: string): LlmTarget {
    const json = this.object(value, path, ['baseUrl', 'model']);
    return { baseUrl: this.str(json, 'baseUrl', `${path}.`).replace(/\/+$/, ''), model: this.str(json, 'model', `${path}.`) };
  }

  secret(env: Env, key: string): string {
    const value = env[key]?.trim();
    if (!value) this.missing('.env', key);
    return value ?? '';
  }
}

const KEYS = [
  'port', 'llm', 'fallbackLlm', 'embed', 'rag', 'health', 'firstByteTimeoutMs', 'warmUpTimeoutMs', 'numCtx', 'numPredict',
  'keepAlive', 'think', 'promptVersion', 'promptsDir', 'kbDir', 'toolsFile', 'dataDir', 'featureLevel', 'rateLimitPerMinute',
  'corsOrigins', 'consentNoticeVersion', 'retentionDays', 'maxMessages', 'maxMessageChars', 'maxBodyBytes',
] as const;

function readJsonFile(path: string, label: string, missing: string): unknown {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    throw new ConfigError([missing]);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new ConfigError([`${label} không phải JSON hợp lệ: ${(error as Error).message}`]);
  }
}

/** config.json of the working directory, parsed; a missing or broken file is a ConfigError. */
export function readConfigFile(): unknown {
  return readJsonFile(CONFIG_FILE, CONFIG_FILE, `không tìm thấy ${CONFIG_FILE} trong thư mục đang chạy`);
}

/** ~/.config/retail-care/assistant-gateway/config.json, parsed; a missing or broken file is a ConfigError. */
export function readUserConfigFile(): unknown {
  return readJsonFile(USER_CONFIG_FILE, USER_CONFIG_LABEL,
    `không tìm thấy ${USER_CONFIG_LABEL}: chạy chatbot-api-deploy/<local|colab|modal>/setup.sh (Windows: setup.cmd)`);
}

/** `{ "llm": { "baseUrl": string, "apiKey": string | null } }`; LLM_BASE_URL / LLM_API_KEY override it when set. */
function userEndpoint(user: unknown, env: Env, problems: string[]): { baseUrl: string; apiKey?: string } {
  const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
  if (!isObject(user)) {
    problems.push(`${USER_CONFIG_LABEL} phải là object`);
    return { baseUrl: '' };
  }
  for (const key of Object.keys(user).filter((key) => key !== 'llm')) problems.push(`${USER_CONFIG_LABEL}: khóa lạ "${key}"`);
  if (!isObject(user.llm)) {
    problems.push(user.llm === undefined ? `${USER_CONFIG_LABEL}: thiếu "llm"` : `${USER_CONFIG_LABEL}: "llm" phải là object`);
    return { baseUrl: '' };
  }
  const llm = user.llm;
  for (const key of Object.keys(llm).filter((key) => key !== 'baseUrl' && key !== 'apiKey')) {
    problems.push(`${USER_CONFIG_LABEL}: khóa lạ "llm.${key}"`);
  }
  // An empty variable (e.g. `LLM_API_KEY=` left in .env from the example) does not count as set.
  const baseUrl = env.LLM_BASE_URL?.trim() ? env.LLM_BASE_URL : llm.baseUrl;
  const apiKey = env.LLM_API_KEY?.trim() ? env.LLM_API_KEY : llm.apiKey;
  if (typeof baseUrl !== 'string' || !baseUrl.trim()) {
    problems.push(baseUrl === undefined ? `${USER_CONFIG_LABEL}: thiếu "llm.baseUrl"` : `${USER_CONFIG_LABEL}: "llm.baseUrl" phải là chuỗi không rỗng`);
  }
  if (apiKey !== null && (typeof apiKey !== 'string' || !apiKey.trim())) {
    problems.push(apiKey === undefined ? `${USER_CONFIG_LABEL}: thiếu "llm.apiKey" (chuỗi, hoặc null khi không cần khoá)`
      : `${USER_CONFIG_LABEL}: "llm.apiKey" phải là chuỗi không rỗng hoặc null`);
  }
  return {
    baseUrl: typeof baseUrl === 'string' ? baseUrl.trim().replace(/\/+$/, '') : '',
    ...(typeof apiKey === 'string' && apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
  };
}

/**
 * Non-secret settings come from config.json, and an env var overrides any of them when set (name: the key path in
 * UPPER_SNAKE_CASE, e.g. FEATURE_LEVEL_TECHNICIAN). The chat model endpoint (llm.baseUrl, llm.apiKey) comes from
 * ~/.config/retail-care/assistant-gateway/config.json, overridden by LLM_BASE_URL / LLM_API_KEY. Secrets come only
 * from .env; EMBED_API_KEY is optional. Nothing has a default in code: a missing, wrong or unknown key, or a missing
 * secret, ends in one ConfigError listing all problems.
 */
export function loadConfig(env: Env = process.env, file: unknown = readConfigFile(), user: unknown = readUserConfigFile()): GatewayConfig {
  const r = new Reader();
  const json = r.object(applyEnv(file, env, r.problems), '', KEYS);
  const llmJson = r.object(json.llm, 'llm', ['model']);
  const llm: LlmTarget = { ...userEndpoint(user, env, r.problems), model: r.str(llmJson, 'model', 'llm.') };
  const embedJson = r.object(json.embed, 'embed', ['baseUrl', 'model', 'timeoutMs']);
  const embed = { ...r.target({ baseUrl: embedJson.baseUrl, model: embedJson.model }, 'embed'), timeoutMs: r.int(embedJson, 'timeoutMs', 'embed.') };
  if (env.EMBED_API_KEY?.trim()) embed.apiKey = env.EMBED_API_KEY.trim();
  const rag = r.object(json.rag, 'rag', ['promptBudgetTokens', 'chunkTokens', 'overlapTokens', 'topK', 'minScore', 'retryMs']);
  if (typeof rag.minScore !== 'number' || rag.minScore < 0 || rag.minScore > 1) {
    r.problems.push(rag.minScore === undefined ? `${CONFIG_FILE}: thiếu "rag.minScore"` : `${CONFIG_FILE}: "rag.minScore" phải là số từ 0 tới 1`);
  }
  const health = r.object(json.health, 'health', ['intervalMs', 'timeoutMs', 'activeWindowMs', 'retryAfterMs']);
  if (!('think' in json)) r.problems.push(`${CONFIG_FILE}: thiếu "think" (true, false hoặc null)`);
  else if (json.think !== null && typeof json.think !== 'boolean') r.problems.push(`${CONFIG_FILE}: "think" phải là true, false hoặc null`);
  if (!('fallbackLlm' in json)) r.problems.push(`${CONFIG_FILE}: thiếu "fallbackLlm" (object hoặc null)`);
  const cors = json.corsOrigins;
  if (!Array.isArray(cors) || !cors.length || !cors.every((origin) => typeof origin === 'string')) {
    r.problems.push(cors === undefined ? `${CONFIG_FILE}: thiếu "corsOrigins"` : `${CONFIG_FILE}: "corsOrigins" phải là mảng chuỗi`);
  }
  const levels = r.object(json.featureLevel, 'featureLevel', ['TECHNICIAN', 'CUSTOMER']);

  const config: GatewayConfig = {
    port: r.int(json, 'port'),
    jwtSecret: r.secret(env, 'JWT_SECRET'),
    logHashSecret: r.secret(env, 'LOG_HASH_SECRET'),
    llm,
    fallbackLlm: json.fallbackLlm === null || json.fallbackLlm === undefined ? undefined : r.target(json.fallbackLlm, 'fallbackLlm'),
    embed,
    rag: {
      promptBudgetTokens: r.int(rag, 'promptBudgetTokens', 'rag.'), chunkTokens: r.int(rag, 'chunkTokens', 'rag.'),
      overlapTokens: r.int(rag, 'overlapTokens', 'rag.'), topK: r.int(rag, 'topK', 'rag.'),
      minScore: rag.minScore as number, retryMs: r.int(rag, 'retryMs', 'rag.'),
    },
    firstByteTimeoutMs: r.int(json, 'firstByteTimeoutMs'),
    warmUpTimeoutMs: r.int(json, 'warmUpTimeoutMs'),
    health: {
      intervalMs: r.int(health, 'intervalMs', 'health.'), timeoutMs: r.int(health, 'timeoutMs', 'health.'),
      activeWindowMs: r.int(health, 'activeWindowMs', 'health.'), retryAfterMs: r.int(health, 'retryAfterMs', 'health.'),
    },
    numCtx: r.int(json, 'numCtx'),
    numPredict: r.int(json, 'numPredict'),
    keepAlive: r.str(json, 'keepAlive'),
    think: typeof json.think === 'boolean' ? json.think : undefined,
    promptVersion: r.str(json, 'promptVersion'),
    promptsDir: r.str(json, 'promptsDir'),
    kbDir: r.str(json, 'kbDir'),
    toolsFile: r.str(json, 'toolsFile'),
    dataDir: r.str(json, 'dataDir'),
    featureLevel: { TECHNICIAN: r.level(levels, 'TECHNICIAN'), CUSTOMER: r.level(levels, 'CUSTOMER') },
    rateLimitPerMinute: r.int(json, 'rateLimitPerMinute'),
    corsOrigins: Array.isArray(cors) ? cors.map((origin) => String(origin).trim()).filter(Boolean) : [],
    consentNoticeVersion: r.str(json, 'consentNoticeVersion'),
    retentionDays: r.int(json, 'retentionDays'),
    maxMessages: r.int(json, 'maxMessages'),
    maxMessageChars: r.int(json, 'maxMessageChars'),
    maxBodyBytes: r.int(json, 'maxBodyBytes'),
  };
  if (r.problems.length) throw new ConfigError(r.problems);
  return config;
}

/** Same pattern syntax as CORS_ALLOWED_ORIGINS of the API Gateway: `*` matches any run of characters. */
export function originAllowed(origin: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => {
    const regex = new RegExp(`^${pattern.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
    return regex.test(origin);
  });
}
