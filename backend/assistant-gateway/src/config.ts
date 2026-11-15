import type { UserRole } from './auth.js';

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
  firstByteTimeoutMs: number;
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

type Env = Record<string, string | undefined>;

function required(env: Env, key: string): string {
  const value = env[key]?.trim();
  if (!value) throw new Error(`${key} must be set`);
  return value;
}

function int(env: Env, key: string, fallback: number): number {
  const raw = env[key];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) throw new Error(`${key} must be a non-negative integer`);
  return value;
}

function level(env: Env, key: string, fallback: FeatureLevel): FeatureLevel {
  const raw = env[key]?.trim().toUpperCase();
  if (!raw) return fallback;
  if (!FEATURE_LEVELS.includes(raw as FeatureLevel)) throw new Error(`${key} must be one of ${FEATURE_LEVELS.join(', ')}`);
  return raw as FeatureLevel;
}

export function loadConfig(env: Env = process.env): GatewayConfig {
  const defaultLevel = level(env, 'FEATURE_LEVEL', 'MVP');
  const fallbackUrl = env.FALLBACK_LLM_BASE_URL?.trim();
  return {
    port: int(env, 'PORT', 8090),
    jwtSecret: required(env, 'JWT_SECRET'),
    logHashSecret: required(env, 'LOG_HASH_SECRET'),
    llm: {
      baseUrl: required(env, 'LLM_BASE_URL').replace(/\/+$/, ''),
      apiKey: env.LLM_API_KEY?.trim() || undefined,
      model: env.CHAT_MODEL?.trim() || 'qwen3:8b',
    },
    fallbackLlm: fallbackUrl
      ? { baseUrl: fallbackUrl.replace(/\/+$/, ''), model: required(env, 'FALLBACK_CHAT_MODEL') }
      : undefined,
    firstByteTimeoutMs: int(env, 'FIRST_BYTE_TIMEOUT_MS', 45_000),
    numCtx: int(env, 'NUM_CTX', 8192),
    numPredict: int(env, 'NUM_PREDICT', 1024),
    keepAlive: env.KEEP_ALIVE?.trim() || '30m',
    think: env.CHAT_THINK === undefined || env.CHAT_THINK === '' ? undefined : env.CHAT_THINK === 'true',
    promptVersion: env.PROMPT_VERSION?.trim() || 'v1',
    promptsDir: env.PROMPTS_DIR?.trim() || 'prompts',
    kbDir: env.KB_DIR?.trim() || 'kb',
    dataDir: env.DATA_DIR?.trim() || 'data',
    featureLevel: {
      TECHNICIAN: level(env, 'FEATURE_LEVEL_TECHNICIAN', defaultLevel),
      CUSTOMER: level(env, 'FEATURE_LEVEL_CUSTOMER', defaultLevel),
    },
    rateLimitPerMinute: int(env, 'RATE_LIMIT_PER_MINUTE', 20),
    corsOrigins: (env.CORS_ALLOWED_ORIGINS ?? 'http://localhost:*,http://127.0.0.1:*')
      .split(',').map((origin) => origin.trim()).filter(Boolean),
    consentNoticeVersion: env.CONSENT_NOTICE_VERSION?.trim() || '1',
    retentionDays: int(env, 'LOG_RETENTION_DAYS', 180),
    maxMessages: int(env, 'MAX_MESSAGES', 60),
    maxMessageChars: int(env, 'MAX_MESSAGE_CHARS', 8000),
    maxBodyBytes: int(env, 'MAX_BODY_BYTES', 512 * 1024),
  };
}

/** Same pattern syntax as CORS_ALLOWED_ORIGINS of the API Gateway: `*` matches any run of characters. */
export function originAllowed(origin: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => {
    const regex = new RegExp(`^${pattern.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
    return regex.test(origin);
  });
}
