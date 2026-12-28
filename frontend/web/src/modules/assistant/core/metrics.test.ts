import { describe, expect, it } from 'vitest';
import { metricsLine, turnMetrics } from './metrics';

describe('turn metrics (ADR-025)', () => {
  it('reads Ollama\'s last line (nanoseconds) into milliseconds', () => {
    const metrics = turnMetrics({ model: 'qwen3.5:9b', done_reason: 'stop', load_duration: 2_000_000_000, prompt_eval_duration: 800_000_000,
      eval_duration: 1_500_000_000, prompt_eval_count: 5795, eval_count: 58 }, 1000, 2200, 4500, 'abc');
    expect(metrics).toEqual({ model: 'qwen3.5:9b', correlationId: 'abc', firstTextMs: 1200, totalMs: 3500, loadMs: 2000, promptEvalMs: 800,
      evalMs: 1500, promptTokens: 5795, outputTokens: 58, doneReason: 'stop' });
    expect(metricsLine(metrics)).toBe('qwen3.5:9b · first text 1,2 s · total 3,5 s · model load 2 s · prompt 5.795 token / 0,8 s · output 58 token / 1,5 s · finish: stop · id abc');
  });

  it('keeps what is missing undefined', () => {
    expect(turnMetrics(undefined, 0, null, 900, null)).toEqual({ firstTextMs: 900, totalMs: 900, model: undefined, correlationId: undefined,
      loadMs: undefined, promptEvalMs: undefined, evalMs: undefined, promptTokens: undefined, outputTokens: undefined, doneReason: undefined });
  });
});
