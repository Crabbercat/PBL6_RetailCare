/** Sliding one-minute window per key, in memory (one Gateway instance). */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(private readonly perMinute: number, private readonly now: () => number = Date.now) {}

  /** Records a hit and returns false when the key is over the limit. */
  allow(key: string): boolean {
    if (this.perMinute === 0) return true;
    const since = this.now() - 60_000;
    const recent = (this.hits.get(key) ?? []).filter((at) => at > since);
    if (recent.length >= this.perMinute) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(this.now());
    this.hits.set(key, recent);
    return true;
  }
}
