import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { ROLE_BY_ROLE_ID, verifyAccessToken, type UserRole } from './auth.js';
import { originAllowed, type FeatureLevel, type GatewayConfig, type LlmTarget } from './config.js';
import { postChat, summarizeStream, UpstreamError, warmUp } from './llm.js';
import { LlmHealth } from './health.js';
import { guardStream, secretWindows } from './leakGuard.js';
import type { PromptBuilder } from './prompt.js';
import type { ScoredChunk } from './rag.js';
import { RateLimiter } from './rateLimit.js';
import type { InteractionStore } from './store.js';
import { toOllamaTool, toolsFor, type ContractTool } from './tools.js';

export const CONTRACT_VERSION = 1;
const BASE = '/api/assistant/v1';


interface Caller {
  userId: number;
  roleId: number;
  role: UserRole;
  userRef: string;
  consent: boolean | null;
}

type Env = { Variables: { caller: Caller; correlationId: string } };

/** MVP-b retrieval; only asked for roles whose KB no longer fits the prompt. */
export interface Retriever {
  retrieve(role: UserRole, query: string): Promise<ScoredChunk[]>;
}

export interface GatewayDeps {
  config: GatewayConfig;
  prompts: PromptBuilder;
  store: InteractionStore;
  /** The tool contract (contract/tools.json); clients never supply tools. */
  tools: readonly ContractTool[];
  retriever?: Retriever;
  health?: LlmHealth;
  fetchImpl?: typeof fetch;
}

interface ClientMessage {
  role: 'user' | 'assistant' | 'tool';
  content: string;
  tool_calls?: unknown[];
  tool_name?: string;
}

const EVENT_TYPES = new Set(['rating', 'action', 'api_result', 'follow_up']);

function errorBody(code: string, message: string) {
  return { code, message };
}

/** Drops client `system` messages and unknown fields (detailed-spec 6.1 step 3). */
function sanitizeMessages(raw: unknown, config: GatewayConfig): ClientMessage[] | string {
  if (!Array.isArray(raw) || raw.length === 0) return 'messages must be a non-empty array';
  const messages: ClientMessage[] = [];
  for (const item of raw as Record<string, unknown>[]) {
    if (typeof item !== 'object' || item === null) return 'invalid message';
    if (item.role === 'system') continue;
    if (item.role !== 'user' && item.role !== 'assistant' && item.role !== 'tool') return `unsupported role ${String(item.role)}`;
    const content = typeof item.content === 'string' ? item.content : '';
    if (content.length > config.maxMessageChars) return 'message too long';
    const message: ClientMessage = { role: item.role, content };
    if (item.role === 'assistant' && Array.isArray(item.tool_calls)) message.tool_calls = item.tool_calls;
    if (item.role === 'tool' && typeof item.tool_name === 'string') message.tool_name = item.tool_name;
    messages.push(message);
  }
  if (messages.length === 0) return 'messages must contain a user message';
  if (messages.length > config.maxMessages) return 'too many messages';
  return messages;
}

export function createApp({ config, prompts, store, tools, retriever, fetchImpl = fetch, health: givenHealth }: GatewayDeps) {
  const health = givenHealth ?? new LlmHealth(config.llm, config.health, Boolean(config.fallbackLlm), fetchImpl);
  const app = new Hono<Env>();
  const limiter = new RateLimiter(config.rateLimitPerMinute);

  app.get('/healthz', (c) => c.json({ status: 'ok' }));

  app.use(`${BASE}/*`, cors({
    origin: (origin) => (originAllowed(origin, config.corsOrigins) ? origin : null),
    allowHeaders: ['Authorization', 'Content-Type', 'X-Conversation-Id', 'X-Request-ID', 'X-Assistant-Tools'],
    allowMethods: ['GET', 'POST', 'PUT', 'OPTIONS'],
    exposeHeaders: ['X-Correlation-Id', 'X-Assistant-Feature-Level', 'Retry-After'],
    maxAge: 600,
  }));

  app.use(`${BASE}/*`, async (c, next) => {
    const correlationId = randomUUID();
    c.set('correlationId', correlationId);
    c.header('X-Correlation-Id', correlationId);
    const header = c.req.header('Authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = token ? verifyAccessToken(token, config.jwtSecret) : null;
    if (!claims) return c.json(errorBody('INVALID_TOKEN', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn'), 401);
    const role = ROLE_BY_ROLE_ID[claims.roleId];
    if (!role) return c.json(errorBody('FORBIDDEN', 'Vai trò này chưa được hỗ trợ trợ lý'), 403);
    const userRef = store.userRef(claims.userId);
    c.set('caller', { ...claims, role, userRef, consent: store.getConsent(userRef) });
    await next();
  });

  app.get(`${BASE}/config`, (c) => {
    const caller = c.get('caller');
    const configured = config.featureLevel[caller.role];
    if (configured !== 'OFF') {
      health.touch();
      if (!health.skipPrimary()) warmUp(config.llm, { keepAlive: config.keepAlive, numCtx: config.numCtx, timeoutMs: config.warmUpTimeoutMs }, fetchImpl);
    }
    return c.json({
      contract_version: CONTRACT_VERSION,
      role: caller.role,
      // MVP while the main model is down and the CPU fallback serves (detailed-spec 9.4).
      feature_level: health.effectiveLevel(configured),
      configured_feature_level: configured,
      prompt_version: prompts.version,
      consent_notice_version: config.consentNoticeVersion,
      consent: caller.consent,
      llm_status: health.value,
      // The definitions the browser validates arguments against before it calls an API; the model gets the same ones.
      tools: toolsFor(tools, caller.role, configured),
    });
  });

  app.put(`${BASE}/consent`, async (c) => {
    const body = await c.req.json().catch(() => null) as { granted?: unknown } | null;
    if (typeof body?.granted !== 'boolean') return c.json(errorBody('VALIDATION_ERROR', 'granted must be boolean'), 422);
    store.setConsent(c.get('caller').userRef, body.granted, config.consentNoticeVersion);
    return c.body(null, 204);
  });

  app.post(`${BASE}/events`, async (c) => {
    const caller = c.get('caller');
    const body = await c.req.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body.type !== 'string' || !EVENT_TYPES.has(body.type)) {
      return c.json(errorBody('VALIDATION_ERROR', 'unknown event type'), 422);
    }
    if (caller.consent === true) {
      // correlation_id from the client names the chat turn the event is about; keep it to label that LLM call.
      const turn = typeof body.correlation_id === 'string' ? body.correlation_id.slice(0, 64) : null;
      store.logEvent({ ...body, correlation_id: turn, event_id: c.get('correlationId'), user_ref: caller.userRef, role: caller.role });
    } else {
      store.logOps({ kind: 'event', type: body.type, role: caller.role });
    }
    return c.body(null, 202);
  });

  app.post(`${BASE}/chat`, async (c) => {
    const caller = c.get('caller');
    const correlationId = c.get('correlationId');
    const level: FeatureLevel = config.featureLevel[caller.role];
    if (level === 'OFF') return c.json(errorBody('DISABLED', 'Trợ lý đang tắt'), 503);
    if (!limiter.allow(caller.userRef)) {
      c.header('Retry-After', '60');
      return c.json(errorBody('RATE_LIMITED', 'Bạn gửi quá nhiều tin nhắn, vui lòng thử lại sau'), 429);
    }
    const length = Number(c.req.header('Content-Length') ?? 0);
    if (length > config.maxBodyBytes) return c.json(errorBody('VALIDATION_ERROR', 'request too large'), 413);
    const raw = await c.req.text();
    if (Buffer.byteLength(raw) > config.maxBodyBytes) return c.json(errorBody('VALIDATION_ERROR', 'request too large'), 413);
    let body: Record<string, unknown>;
    try { body = JSON.parse(raw) as Record<string, unknown>; } catch { return c.json(errorBody('VALIDATION_ERROR', 'invalid JSON'), 422); }
    const messages = sanitizeMessages(body.messages, config);
    if (typeof messages === 'string') return c.json(errorBody('VALIDATION_ERROR', messages), 422);
    // The client may only narrow the tools to none (a customer account without a customer profile, spec 5.2).
    const toolsOff = c.req.header('X-Assistant-Tools') === 'none';
    const conversationId = (c.req.header('X-Conversation-Id') ?? '').slice(0, 64) || 'unknown';

    // MVP-b: retrieve for the latest user message; failures mean "no document", never a failed turn.
    let retrieved: ScoredChunk[] = [];
    if (retriever && prompts.usesRag(caller.role)) {
      const question = [...messages].reverse().find((message) => message.role === 'user')?.content ?? '';
      retrieved = await retriever.retrieve(caller.role, question).catch((error: unknown) => {
        console.warn(`[rag] ${correlationId} retrieval failed: ${(error as Error).message}`);
        return [];
      });
    }

    const buildRequest = (effective: FeatureLevel) => {
      const offered = toolsOff ? [] : toolsFor(tools, caller.role, effective).map(toOllamaTool);
      const request: Record<string, unknown> = {
        messages: [{ role: 'system', content: prompts.build(caller.role, effective, retrieved) }, ...messages],
        stream: true,
        keep_alive: config.keepAlive,
        options: { num_ctx: config.numCtx, num_predict: config.numPredict },
      };
      if (offered.length) request.tools = offered;
      if (config.think !== undefined) request.think = config.think;
      return request;
    };

    health.touch();
    // The main model failed recently: go straight to the fallback instead of waiting for its timeout each turn.
    const attempts: { target: LlmTarget; level: FeatureLevel }[] = health.skipPrimary() ? [] : [{ target: config.llm, level }];
    if (config.fallbackLlm) attempts.push({ target: config.fallbackLlm, level: 'MVP' });

    const started = Date.now();
    for (const attempt of attempts) {
      const request = buildRequest(attempt.level);
      let upstream: Response;
      try {
        upstream = await postChat(attempt.target, request, {
          firstByteTimeoutMs: config.firstByteTimeoutMs, signal: c.req.raw.signal, fetchImpl,
        });
      } catch (error) {
        console.warn(`[chat] ${correlationId} ${attempt.target.baseUrl}: ${(error as Error).message}`);
        if (attempt.target === config.llm && error instanceof UpstreamError) health.markDown();
        continue;
      }
      const primary = attempt.target === config.llm;
      if (primary) health.markOk();
      // Cut the reply if it starts reciting the system prompt's rules.
      const systemPrompt = (request.messages as { content: string }[])[0].content;
      const guarded = guardStream(upstream.body!, secretWindows(systemPrompt), () => {
        console.warn(`[guard] ${correlationId} reply cut: it repeated the system prompt`);
        store.logOps({ kind: 'prompt_leak_blocked', correlation_id: correlationId, role: caller.role });
      });
      const [toClient, toLog] = guarded.tee();
      void summarizeStream(toLog).then((summary) => {
        const latencyMs = Date.now() - started;
        store.logOps({
          kind: 'llm_call', correlation_id: correlationId, user_ref: caller.userRef, role: caller.role,
          model: attempt.target.model, degraded: !primary, latency_ms: latencyMs, kb_chunks: retrieved.length,
          // Rough GPU time for budget tracking (detailed-spec 9.4.2): the main model works for the whole stream.
          gpu_ms: primary ? latencyMs : 0,
          prompt_tokens: summary.promptTokens, output_tokens: summary.outputTokens, error: summary.error,
        });
        if (caller.consent !== true) return;
        store.logConversation({ conversation_id: conversationId, user_ref: caller.userRef, role: caller.role, feature_level: attempt.level });
        store.logLlmCall({
          correlation_id: correlationId, conversation_id: conversationId, user_ref: caller.userRef, role: caller.role,
          model: attempt.target.model, prompt_version: prompts.version, kb_version: prompts.kbVersion,
          feature_level: attempt.level, messages, tools: request.tools ?? [],
          kb_chunks: retrieved.map((chunk) => ({ id: chunk.id, score: Number(chunk.score.toFixed(3)) })),
          response: { content: summary.content, tool_calls: summary.toolCalls },
          prompt_tokens: summary.promptTokens, output_tokens: summary.outputTokens, latency_ms: latencyMs,
        });
      }).catch((error: unknown) => console.warn(`[chat] ${correlationId} log failed`, error));
      return new Response(toClient, {
        status: 200,
        headers: {
          'Content-Type': 'application/x-ndjson',
          'Cache-Control': 'no-cache',
          'X-Accel-Buffering': 'no',
          'X-Correlation-Id': correlationId,
          'X-Assistant-Feature-Level': attempt.level,
          ...corsHeaders(c.res.headers),
        },
      });
    }
    store.logOps({ kind: 'llm_call', correlation_id: correlationId, role: caller.role, error: 'unavailable', latency_ms: Date.now() - started });
    c.header('Retry-After', '30');
    return c.json(errorBody('UNAVAILABLE', 'Trợ lý tạm thời không khả dụng'), 503);
  });

  return app;
}

/** A raw Response bypasses Hono's header merge, so copy the CORS headers set by the middleware. */
function corsHeaders(headers: Headers): Record<string, string> {
  const copied: Record<string, string> = {};
  headers.forEach((value, key) => {
    if (key.startsWith('access-control-') || key === 'vary') copied[key] = value;
  });
  return copied;
}
