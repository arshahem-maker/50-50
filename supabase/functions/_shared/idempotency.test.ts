import { assertEquals, assertNotEquals, assertThrows } from 'jsr:@std/assert@^1';

import { requestHash, requireIdempotencyKey, stableStringify } from './idempotency.ts';

Deno.test('stableStringify ignores key order, recursively', () => {
  assertEquals(
    stableStringify({ b: 1, a: { d: 2, c: 3 } }),
    stableStringify({ a: { c: 3, d: 2 }, b: 1 }),
  );
});

Deno.test('requestHash differs for different bodies and routes', async () => {
  const a = await requestHash('purchase', { x: 1 });
  assertEquals(a, await requestHash('purchase', { x: 1 }));
  assertNotEquals(a, await requestHash('purchase', { x: 2 }));
  assertNotEquals(a, await requestHash('transfer', { x: 1 }));
});

Deno.test(
  'requireIdempotencyKey accepts UUIDs and URL-safe keys, rejects missing and bad ones',
  () => {
    const req = (key?: string) =>
      new Request('http://x', key === undefined ? {} : { headers: { 'idempotency-key': key } });
    assertEquals(
      requireIdempotencyKey(req('123e4567-e89b-42d3-a456-426614174000')),
      '123e4567-e89b-42d3-a456-426614174000',
    );
    assertEquals(requireIdempotencyKey(req('abcdefghijklmnop')), 'abcdefghijklmnop');
    assertThrows(() => requireIdempotencyKey(req()), Error, 'required');
    assertThrows(() => requireIdempotencyKey(req('short')), Error);
    assertThrows(() => requireIdempotencyKey(req('has spaces here, not ok')), Error);
  },
);
