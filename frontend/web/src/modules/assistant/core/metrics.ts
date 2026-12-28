import type { TurnMetrics } from '../contract';

/** Ollama's last line as ChatOllama keeps it in response_metadata (nanoseconds). */
interface OllamaMetadata {
  model?: string;
  done_reason?: string;
  load_duration?: number;
  prompt_eval_duration?: number;
  eval_duration?: number;
  prompt_eval_count?: number;
  eval_count?: number;
}

const ms = (ns: number | undefined) => (typeof ns === 'number' ? Math.round(ns / 1_000_000) : undefined);

/** The numbers of one LLM call (ADR-025); missing fields stay undefined. */
export function turnMetrics(metadata: unknown, startedAt: number, firstTextAt: number | null, endedAt: number, correlationId: string | null): TurnMetrics {
  const meta = (metadata ?? {}) as OllamaMetadata;
  return {
    model: meta.model,
    correlationId: correlationId ?? undefined,
    firstTextMs: (firstTextAt ?? endedAt) - startedAt,
    totalMs: endedAt - startedAt,
    loadMs: ms(meta.load_duration),
    promptEvalMs: ms(meta.prompt_eval_duration),
    evalMs: ms(meta.eval_duration),
    promptTokens: meta.prompt_eval_count,
    outputTokens: meta.eval_count,
    doneReason: meta.done_reason,
  };
}

const seconds = (value: number) => `${(value / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} s`;

/** One line for the test page and transcripts, e.g. "qwen3.5:9b · first text 1,2 s · total 3,4 s · …". */
export function metricsLine(metrics: TurnMetrics): string {
  const parts = [
    metrics.model,
    `first text ${seconds(metrics.firstTextMs)}`,
    `total ${seconds(metrics.totalMs)}`,
    metrics.loadMs !== undefined ? `model load ${seconds(metrics.loadMs)}` : undefined,
    metrics.promptTokens !== undefined ? `prompt ${metrics.promptTokens.toLocaleString('vi-VN')} token${metrics.promptEvalMs !== undefined ? ` / ${seconds(metrics.promptEvalMs)}` : ''}` : undefined,
    metrics.outputTokens !== undefined ? `output ${metrics.outputTokens.toLocaleString('vi-VN')} token${metrics.evalMs !== undefined ? ` / ${seconds(metrics.evalMs)}` : ''}` : undefined,
    metrics.doneReason ? `finish: ${metrics.doneReason}` : undefined,
    metrics.correlationId ? `id ${metrics.correlationId}` : undefined,
  ];
  return parts.filter(Boolean).join(' · ');
}
