/**
 * Fixed-window rate limiter, in memory per isolate (ADR 0006).
 * Isolates do not share memory, so the real ceiling is limit × isolates. Acceptable for v1 abuse control.
 */
export interface RateDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export class FixedWindowRateLimiter {
  readonly #limit: number;
  readonly #windowMs: number;
  readonly #now: () => number;
  readonly #windows = new Map<string, { start: number; count: number }>();

  constructor(limit: number, windowMs: number, now: () => number = () => Date.now()) {
    this.#limit = limit;
    this.#windowMs = windowMs;
    this.#now = now;
  }

  check(key: string): RateDecision {
    const now = this.#now();
    const current = this.#windows.get(key);
    if (current === undefined || now - current.start >= this.#windowMs) {
      this.#windows.set(key, { start: now, count: 1 });
      return { allowed: true, remaining: this.#limit - 1, retryAfterSeconds: 0 };
    }
    current.count += 1;
    return {
      allowed: current.count <= this.#limit,
      remaining: Math.max(0, this.#limit - current.count),
      retryAfterSeconds: Math.max(0, Math.ceil((current.start + this.#windowMs - now) / 1000)),
    };
  }
}
