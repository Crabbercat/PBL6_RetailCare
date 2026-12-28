import { errorMessage } from '../../../api/errorMessages';
import type { AssistantError, AssistantHost, FeatureLevel, UserRole } from '../contract';
import type { ContractTool } from './tools';

export const LLM_FIRST_BYTE_TIMEOUT_MS = 60_000;
const BASE = '/api/assistant/v1';

export interface GatewayConfigResult {
  role: UserRole;
  feature_level: FeatureLevel;
  prompt_version: string;
  consent_notice_version: string;
  consent: boolean | null;
  /** The Gateway's tool contract for this user and level: what the model may call and with which arguments. */
  tools: ContractTool[];
}

export class GatewayError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

function url(host: AssistantHost, path: string): string {
  return `${host.endpoints.assistant.replace(/\/+$/, '')}${BASE}${path}`;
}

async function authHeaders(host: AssistantHost): Promise<Record<string, string>> {
  const token = await host.getAccessToken();
  if (!token) throw new GatewayError(401, 'INVALID_TOKEN', 'Please sign in to continue.');
  return { Authorization: `Bearer ${token}` };
}

async function toGatewayError(response: Response): Promise<GatewayError> {
  const body = await response.json().catch(() => ({})) as { code?: string; message?: string };
  return new GatewayError(response.status, body.code ?? 'INTERNAL', errorMessage(response.status));
}

export interface QueueStatusResult {
  user_pending: number;
  queue_size: number;
  active: number;
  max_capacity: number;
  max_per_user: number;
  resume_below_per_user: number;
  user_blocked: boolean;
  queue_full: boolean;
}

export async function fetchConfig(host: AssistantHost, signal?: AbortSignal): Promise<GatewayConfigResult> {
  const response = await fetch(url(host, '/config'), { headers: await authHeaders(host), signal });
  if (!response.ok) throw await toGatewayError(response);
  return response.json() as Promise<GatewayConfigResult>;
}

export async function fetchQueueStatus(host: AssistantHost, signal?: AbortSignal): Promise<QueueStatusResult> {
  const response = await fetch(url(host, '/queue/status'), { headers: await authHeaders(host), signal });
  if (!response.ok) throw await toGatewayError(response);
  return response.json() as Promise<QueueStatusResult>;
}

export async function putConsent(host: AssistantHost, granted: boolean): Promise<void> {
  const response = await fetch(url(host, '/consent'), {
    method: 'PUT',
    headers: { ...await authHeaders(host), 'Content-Type': 'application/json' },
    body: JSON.stringify({ granted }),
  });
  if (!response.ok) throw await toGatewayError(response);
}

/** Quality signals the Gateway cannot see itself (detailed-spec 7.1). Fire-and-forget. */
export function postEvent(host: AssistantHost, event: Record<string, unknown>): void {
  void (async () => {
    await fetch(url(host, '/events'), {
      method: 'POST',
      headers: { ...await authHeaders(host), 'Content-Type': 'application/json' },
      body: JSON.stringify(event),
    });
  })().catch(() => undefined);
}

export interface ChatFetchHooks {
  conversationId(): string;
  /** True when this user must get no tools (a customer account without a customer profile, spec 5.2). */
  toolsOff(): boolean;
  onResponse(info: { correlationId: string | null; featureLevel: FeatureLevel | null }): void;
}

/**
 * fetch for ChatOllama: the ollama client posts to `<baseUrl>/api/chat`; this maps it to the
 * Gateway's `/api/assistant/v1/chat`, adds a fresh token and the conversation id, and fails
 * if no response arrives within 60 s (detailed-spec 5.3). Does not use the app's 15 s apiRequest.
 */
export function createChatFetch(host: AssistantHost, hooks: ChatFetchHooks): typeof fetch {
  return async (input, init = {}) => {
    const target = String(input instanceof Request ? input.url : input).replace(/\/api\/chat$/, '/chat');
    const headers = new Headers(init.headers);
    for (const [key, value] of Object.entries(await authHeaders(host))) headers.set(key, value);
    headers.set('X-Conversation-Id', hooks.conversationId());
    // The Gateway picks the tools; a client can only turn them off.
    if (hooks.toolsOff()) headers.set('X-Assistant-Tools', 'none');
    const timeout = AbortSignal.timeout(LLM_FIRST_BYTE_TIMEOUT_MS);
    const response = await fetch(target, {
      ...init,
      headers,
      signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
    }).catch((error: unknown) => {
      if (timeout.aborted && !init.signal?.aborted) throw new GatewayError(504, 'UNAVAILABLE', 'LLM timeout');
      throw error;
    });
    if (!response.ok) throw await toGatewayError(response);
    hooks.onResponse({
      correlationId: response.headers.get('X-Correlation-Id'),
      featureLevel: response.headers.get('X-Assistant-Feature-Level') as FeatureLevel | null,
    });
    return response;
  };
}

/**
 * The model ended a turn with no text and no tool call (docs/chatbot/ADR.md ADR-035). doneReason is Ollama's
 * done_reason: "length" means it ran out of tokens (conversation or answer too long).
 */
export class EmptyReplyError extends Error {
  constructor(readonly doneReason: string | undefined) {
    super(`empty reply (${doneReason ?? 'no done_reason'})`);
  }
}

export function toAssistantError(error: unknown): AssistantError {
  if (error instanceof EmptyReplyError) {
    return error.doneReason === 'length'
      ? { code: 'EMPTY_REPLY', message: 'This conversation is too long for Steve to reply. Start a new conversation.', retryable: false }
      : { code: 'EMPTY_REPLY', message: 'Steve did not respond. Please ask again.', retryable: true };
  }
  if (error instanceof GatewayError) {
    if (error.status === 401) return { code: 'AUTH_EXPIRED', message: 'Your session has expired. Please sign in again.', retryable: false };
    if (error.status === 429) return { code: 'RATE_LIMITED', message: 'Please wait a few minutes before sending another message.', retryable: true };
    if (error.status === 503 || error.status === 504 || error.status === 502) {
      return { code: 'UNAVAILABLE', message: 'Steve is temporarily unavailable. You can still use the rest of the site.', retryable: true };
    }
    return { code: 'INTERNAL', message: errorMessage(error.status), retryable: error.status >= 500 };
  }
  if (error instanceof TypeError) {
    return { code: 'UNAVAILABLE', message: 'We could not connect to Steve. You can still use the rest of the site.', retryable: true };
  }
  return { code: 'INTERNAL', message: 'Steve encountered an error. Please try again.', retryable: true };
}
