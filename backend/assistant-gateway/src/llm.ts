import type { LlmTarget } from './config.js';

export class UpstreamError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

/**
 * POSTs an Ollama /api/chat request. Fails if the response headers (≈ first token,
 * Ollama flushes headers with the first chunk) do not arrive within `firstByteTimeoutMs`.
 * Once streaming has started there is no Gateway deadline; the client aborts via `signal`.
 */
export async function postChat(
  target: LlmTarget,
  body: Record<string, unknown>,
  options: { firstByteTimeoutMs: number; signal?: AbortSignal; fetchImpl?: typeof fetch },
): Promise<Response> {
  const controller = new AbortController();
  const onClientAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onClientAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), options.firstByteTimeoutMs);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (target.apiKey) headers.Authorization = `Bearer ${target.apiKey}`;
  try {
    const response = await (options.fetchImpl ?? fetch)(`${target.baseUrl}/api/chat`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...body, model: target.model }),
      signal: controller.signal,
    });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new UpstreamError(`LLM responded ${response.status}`, response.status);
    }
    return response;
  } catch (error) {
    if (error instanceof UpstreamError) throw error;
    throw new UpstreamError(controller.signal.aborted ? 'LLM first byte timeout' : `LLM unreachable: ${String(error)}`);
  } finally {
    // The abort listener stays: client aborts must still cancel the open stream.
    clearTimeout(timer);
  }
}

// Long enough for a Modal cold start; aborting earlier makes Ollama abort the load.
const WARM_UP_TIMEOUT_MS = 300_000;
const warmingUp = new Set<string>();

/**
 * Fire-and-forget warm-up when the chat opens: an /api/chat with no messages makes Ollama load
 * the model (and wakes a scaled-to-zero Modal container). `numCtx` must match chat requests,
 * otherwise Ollama reloads the model on the first turn. One warm-up per target at a time.
 */
export function warmUp(
  target: LlmTarget,
  options: { keepAlive: string; numCtx: number },
  fetchImpl: typeof fetch = fetch,
): void {
  if (warmingUp.has(target.baseUrl)) return;
  warmingUp.add(target.baseUrl);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (target.apiKey) headers.Authorization = `Bearer ${target.apiKey}`;
  fetchImpl(`${target.baseUrl}/api/chat`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ model: target.model, messages: [], keep_alive: options.keepAlive, options: { num_ctx: options.numCtx } }),
    signal: AbortSignal.timeout(WARM_UP_TIMEOUT_MS),
  })
    .then((response) => response.body?.cancel())
    .catch(() => undefined)
    .finally(() => warmingUp.delete(target.baseUrl));
}

/** Ollama /api/embed: one vector per input. */
export async function embed(target: LlmTarget, inputs: string[], fetchImpl: typeof fetch = fetch): Promise<number[][]> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (target.apiKey) headers.Authorization = `Bearer ${target.apiKey}`;
  const response = await fetchImpl(`${target.baseUrl}/api/embed`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ model: target.model, input: inputs }),
    signal: AbortSignal.timeout(EMBED_TIMEOUT_MS),
  });
  if (!response.ok) throw new UpstreamError(`embedding responded ${response.status}`, response.status);
  const body = await response.json() as { embeddings?: number[][] };
  if (!Array.isArray(body.embeddings) || body.embeddings.length !== inputs.length) throw new UpstreamError('bad embedding response');
  return body.embeddings;
}

// Generous: the first call loads the embedding model.
const EMBED_TIMEOUT_MS = 120_000;

export interface ChatSummary {
  content: string;
  toolCalls: unknown[];
  promptTokens?: number;
  outputTokens?: number;
  error?: string;
}

/** Rebuilds the final assistant message from an Ollama NDJSON stream, for logging. */
export async function summarizeStream(stream: ReadableStream<Uint8Array>): Promise<ChatSummary> {
  const text = await new Response(stream).text();
  const summary: ChatSummary = { content: '', toolCalls: [] };
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      const chunk = JSON.parse(line) as {
        message?: { content?: string; tool_calls?: unknown[] };
        prompt_eval_count?: number; eval_count?: number; error?: string;
      };
      summary.content += chunk.message?.content ?? '';
      if (chunk.message?.tool_calls) summary.toolCalls.push(...chunk.message.tool_calls);
      if (chunk.prompt_eval_count !== undefined) summary.promptTokens = chunk.prompt_eval_count;
      if (chunk.eval_count !== undefined) summary.outputTokens = chunk.eval_count;
      if (chunk.error) summary.error = chunk.error;
    } catch {
      summary.error = 'unparseable chunk';
    }
  }
  return summary;
}
