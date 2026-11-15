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

/** Fire-and-forget warm-up: wakes a scaled-to-zero Modal container when the chat opens. */
export function warmUp(target: LlmTarget, fetchImpl: typeof fetch = fetch): void {
  const headers: Record<string, string> = {};
  if (target.apiKey) headers.Authorization = `Bearer ${target.apiKey}`;
  fetchImpl(`${target.baseUrl}/api/tags`, { headers, signal: AbortSignal.timeout(5_000) })
    .then((response) => response.body?.cancel())
    .catch(() => undefined);
}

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
