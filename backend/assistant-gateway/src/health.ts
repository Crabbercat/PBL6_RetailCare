import type { FeatureLevel, LlmTarget } from './config.js';

export type LlmStatus = 'unknown' | 'ok' | 'degraded' | 'unavailable';

export interface HealthOptions {
  /** Time between checks while users are active. */
  intervalMs: number;
  timeoutMs: number;
  /** Checks run only if someone used the assistant this recently, so an idle Modal container can scale to zero. */
  activeWindowMs: number;
  /** After a failure, chat goes straight to the fallback model for this long (no first-byte timeout per turn). */
  retryAfterMs: number;
}

/**
 * Health of the main (GPU) model, detailed-spec 9.4: periodic GET /api/tags while the assistant is in use, plus the
 * outcome of every chat turn. While it is down and a CPU fallback exists, the effective level drops to MVP and is
 * restored once a check or a turn succeeds again.
 */
export class LlmHealth {
  private status: 'unknown' | 'ok' | 'unavailable' = 'unknown';
  private downUntil = 0;
  private lastActivity = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly target: LlmTarget,
    private readonly options: HealthOptions,
    private readonly hasFallback: boolean,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  /** A user opened the chat or sent a message. */
  touch(): void {
    this.lastActivity = this.now();
  }

  markOk(): void {
    this.status = 'ok';
    this.downUntil = 0;
  }

  markDown(): void {
    this.status = 'unavailable';
    this.downUntil = this.now() + this.options.retryAfterMs;
  }

  /** Skip the main model for this turn: it failed recently and there is a fallback to use instead. */
  skipPrimary(): boolean {
    return this.hasFallback && this.status === 'unavailable' && this.now() < this.downUntil;
  }

  get value(): LlmStatus {
    if (this.status === 'unavailable') return this.hasFallback ? 'degraded' : 'unavailable';
    return this.status;
  }

  /** Level actually offered: MVP while the main model is down and the fallback serves. */
  effectiveLevel(configured: FeatureLevel): FeatureLevel {
    return configured !== 'OFF' && this.value === 'degraded' ? 'MVP' : configured;
  }

  async check(): Promise<void> {
    const headers: Record<string, string> = {};
    if (this.target.apiKey) headers.Authorization = `Bearer ${this.target.apiKey}`;
    try {
      const response = await this.fetchImpl(`${this.target.baseUrl}/api/tags`, { headers, signal: AbortSignal.timeout(this.options.timeoutMs) });
      await response.body?.cancel();
      if (response.ok) this.markOk();
      else this.markDown();
    } catch {
      this.markDown();
    }
  }

  /** One scheduled tick: checks only while the assistant is in use. */
  async tick(): Promise<void> {
    if (this.now() - this.lastActivity <= this.options.activeWindowMs) await this.check();
  }

  start(): () => void {
    const timer = setInterval(() => void this.tick(), this.options.intervalMs);
    timer.unref();
    return () => clearInterval(timer);
  }
}
