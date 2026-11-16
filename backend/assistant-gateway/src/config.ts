import { readFileSync } from 'node:fs';
import type { UserRole } from './auth.js';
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
  embed: LlmTarget;
  /** The role's KB goes into the prompt while it fits promptBudgetTokens, otherwise it is retrieved (MVP-b). */
  rag: RagConfig;
  firstByteTimeoutMs: number;
  /** Periodic check of the main model while the assistant is in use (detailed-spec 9.4). */
  health: HealthOptions;
  numCtx: number;
  numPredict: number;
  keepAlive: string;
  /** Sent as Ollama `think`; unset leaves the model default. */
  think?: boolean;
  promptVersion: string;
  promptsDir: string;
  kbDir: string;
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
}

type Env = Record<string, string | undefined>;
type Json = Record<string, unknown>;

/** Settings that used to be env vars; now ignored, so warn instead of failing silently. */
const LEGACY_ENV = [
  'CHAT_MODEL', 'CHAT_THINK', 'FIRST_BYTE_TIMEOUT_MS', 'NUM_CTX', 'NUM_PREDICT', 'KEEP_ALIVE', 'PROMPT_VERSION',
  'PROMPTS_DIR', 'KB_DIR', 'DATA_DIR', 'FEATURE_LEVEL', 'FEATURE_LEVEL_TECHNICIAN', 'FEATURE_LEVEL_CUSTOMER',
  'FALLBACK_LLM_BASE_URL', 'FALLBACK_CHAT_MODEL', 'RATE_LIMIT_PER_MINUTE', 'CORS_ALLOWED_ORIGINS',
  'CONSENT_NOTICE_VERSION', 'LOG_RETENTION_DAYS', 'MAX_MESSAGES', 'MAX_MESSAGE_CHARS', 'MAX_BODY_BYTES',
];

function secret(env: Env, key: string): string {
  const value = env[key]?.trim();
  if (!value) throw new Error(`${key} must be set`);
  return value;
}

function object(value: unknown, path: string, keys: readonly string[]): Json {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error(`${path} must be an object`);
  const unknown = Object.keys(value).filter((key) => !keys.includes(key));
  if (unknown.length) throw new Error(`${path}: unknown key ${unknown.join(', ')}`);
  return value as Json;
}

function str(json: Json, key: string, path: string): string {
  const value = json[key];
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${path}${key} must be a non-empty string`);
  return value.trim();
}

function int(json: Json, key: string): number {
  const value = json[key];
  if (!Number.isInteger(value) || (value as number) < 0) throw new Error(`${key} must be a non-negative integer`);
  return value as number;
}

function level(json: Json, role: UserRole): FeatureLevel {
  const value = json[role];
  if (!FEATURE_LEVELS.includes(value as FeatureLevel)) throw new Error(`featureLevel.${role} must be one of ${FEATURE_LEVELS.join(', ')}`);
  return value as FeatureLevel;
}

function llmTarget(value: unknown, path: string): LlmTarget {
  const json = object(value, path, ['baseUrl', 'model']);
  return { baseUrl: str(json, 'baseUrl', `${path}.`).replace(/\/+$/, ''), model: str(json, 'model', `${path}.`) };
}

function ragConfig(value: unknown): RagConfig {
  const json = object(value, 'rag', ['promptBudgetTokens', 'chunkTokens', 'overlapTokens', 'topK', 'minScore']);
  const minScore = json.minScore;
  if (typeof minScore !== 'number' || minScore < 0 || minScore > 1) throw new Error('rag.minScore must be a number between 0 and 1');
  return {
    promptBudgetTokens: int(json, 'promptBudgetTokens'), chunkTokens: int(json, 'chunkTokens'),
    overlapTokens: int(json, 'overlapTokens'), topK: int(json, 'topK'), minScore,
  };
}

function healthOptions(value: unknown): HealthOptions {
  const json = object(value, 'health', ['intervalMs', 'timeoutMs', 'activeWindowMs', 'retryAfterMs']);
  return { intervalMs: int(json, 'intervalMs'), timeoutMs: int(json, 'timeoutMs'),
    activeWindowMs: int(json, 'activeWindowMs'), retryAfterMs: int(json, 'retryAfterMs') };
}

const KEYS = [
  'port', 'llm', 'fallbackLlm', 'embed', 'rag', 'health', 'firstByteTimeoutMs', 'numCtx', 'numPredict', 'keepAlive', 'think', 'promptVersion',
  'promptsDir', 'kbDir', 'dataDir', 'featureLevel', 'rateLimitPerMinute', 'corsOrigins', 'consentNoticeVersion',
  'retentionDays', 'maxMessages', 'maxMessageChars', 'maxBodyBytes',
] as const;

/**
 * Settings come from config.json (path: CONFIG_FILE, default ./config.json); every key is required.
 * Env vars hold only secrets (LLM_API_KEY, EMBED_API_KEY), plus LLM_BASE_URL / EMBED_BASE_URL to override the
 * base URLs where the Gateway runs (host vs container vs Modal).
 */
export function loadConfig(env: Env = process.env, file?: unknown): GatewayConfig {
  const path = env.CONFIG_FILE?.trim() || 'config.json';
  const json = object(file ?? JSON.parse(readFileSync(path, 'utf8')), path, KEYS);
  const llm = llmTarget(json.llm, 'llm');
  const baseUrlOverride = env.LLM_BASE_URL?.trim();
  if (baseUrlOverride) llm.baseUrl = baseUrlOverride.replace(/\/+$/, '');
  llm.apiKey = env.LLM_API_KEY?.trim() || undefined;
  const embed = llmTarget(json.embed, 'embed');
  const embedOverride = env.EMBED_BASE_URL?.trim();
  if (embedOverride) embed.baseUrl = embedOverride.replace(/\/+$/, '');
  embed.apiKey = env.EMBED_API_KEY?.trim() || undefined;
  if (json.think !== null && typeof json.think !== 'boolean') throw new Error('think must be true, false or null');
  const cors = json.corsOrigins;
  if (!Array.isArray(cors) || !cors.every((origin) => typeof origin === 'string')) throw new Error('corsOrigins must be an array of strings');
  const levels = object(json.featureLevel, 'featureLevel', ['TECHNICIAN', 'CUSTOMER']);

  const ignored = LEGACY_ENV.filter((key) => env[key] !== undefined);
  if (ignored.length) console.warn(`[config] ignoring env ${ignored.join(', ')}: set them in ${path}`);

  return {
    port: int(json, 'port'),
    jwtSecret: secret(env, 'JWT_SECRET'),
    logHashSecret: secret(env, 'LOG_HASH_SECRET'),
    llm,
    fallbackLlm: json.fallbackLlm === null ? undefined : llmTarget(json.fallbackLlm, 'fallbackLlm'),
    embed,
    rag: ragConfig(json.rag),
    firstByteTimeoutMs: int(json, 'firstByteTimeoutMs'),
    health: healthOptions(json.health),
    numCtx: int(json, 'numCtx'),
    numPredict: int(json, 'numPredict'),
    keepAlive: str(json, 'keepAlive', ''),
    think: json.think === null ? undefined : json.think,
    promptVersion: str(json, 'promptVersion', ''),
    promptsDir: str(json, 'promptsDir', ''),
    kbDir: str(json, 'kbDir', ''),
    dataDir: str(json, 'dataDir', ''),
    featureLevel: { TECHNICIAN: level(levels, 'TECHNICIAN'), CUSTOMER: level(levels, 'CUSTOMER') },
    rateLimitPerMinute: int(json, 'rateLimitPerMinute'),
    corsOrigins: cors.map((origin: string) => origin.trim()).filter(Boolean),
    consentNoticeVersion: str(json, 'consentNoticeVersion', ''),
    retentionDays: int(json, 'retentionDays'),
    maxMessages: int(json, 'maxMessages'),
    maxMessageChars: int(json, 'maxMessageChars'),
    maxBodyBytes: int(json, 'maxBodyBytes'),
  };
}

/** Same pattern syntax as CORS_ALLOWED_ORIGINS of the API Gateway: `*` matches any run of characters. */
export function originAllowed(origin: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => {
    const regex = new RegExp(`^${pattern.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
    return regex.test(origin);
  });
}
