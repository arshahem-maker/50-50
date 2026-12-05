import { assertEquals } from 'jsr:@std/assert@^1';

import { FixedWindowRateLimiter } from './rate-limit.ts';

Deno.test('allows up to the limit in a window, then blocks with retry-after', () => {
  let now = 0;
  const limiter = new FixedWindowRateLimiter(3, 60_000, () => now);
  assertEquals(limiter.check('k').allowed, true);
  assertEquals(limiter.check('k').allowed, true);
  assertEquals(limiter.check('k').allowed, true);
  const blocked = limiter.check('k');
  assertEquals(blocked.allowed, false);
  assertEquals(blocked.remaining, 0);
  assertEquals(blocked.retryAfterSeconds, 60);
});

Deno.test('resets when the window elapses', () => {
  let now = 0;
  const limiter = new FixedWindowRateLimiter(1, 1000, () => now);
  assertEquals(limiter.check('k').allowed, true);
  assertEquals(limiter.check('k').allowed, false);
  now = 1000;
  assertEquals(limiter.check('k').allowed, true);
});

Deno.test('keys are independent', () => {
  const limiter = new FixedWindowRateLimiter(1, 1000, () => 0);
  assertEquals(limiter.check('a').allowed, true);
  assertEquals(limiter.check('b').allowed, true);
});
