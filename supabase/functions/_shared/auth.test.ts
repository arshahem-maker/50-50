import {
  assert,
  assertEquals,
  assertFalse,
  assertNotEquals,
  assertMatch,
} from 'jsr:@std/assert@^1';

import {
  base64url,
  bearerToken,
  generateAgentKey,
  parseAgentKey,
  sha256Hex,
  timingSafeEqualHex,
} from './auth.ts';

Deno.test('generated keys match the documented format and hash to their stored value', async () => {
  const gen = await generateAgentKey();
  assertMatch(gen.key, /^aw_test_[a-z0-9]{6}_[A-Za-z0-9_-]{43}$/);
  assertEquals(gen.key.startsWith(gen.prefix + '_'), true);
  assertEquals(gen.hash, await sha256Hex(gen.key));
  assertEquals(gen.hash.length, 64);
});

Deno.test('each generated key is unique', async () => {
  const a = await generateAgentKey();
  const b = await generateAgentKey();
  assertNotEquals(a.key, b.key);
  assertNotEquals(a.prefix, b.prefix);
});

Deno.test('parseAgentKey accepts a valid key and rejects malformed ones', async () => {
  const gen = await generateAgentKey();
  const parsed = parseAgentKey(gen.key);
  assertEquals(parsed?.prefix, gen.prefix);
  assertEquals(parseAgentKey('aw_live_abcdef_' + 'a'.repeat(43)), null);
  assertEquals(parseAgentKey('aw_test_abc_' + 'a'.repeat(43)), null);
  assertEquals(parseAgentKey('aw_test_abcdef_short'), null);
  assertEquals(parseAgentKey(''), null);
});

Deno.test('constant-time comparison: equal, different and different-length strings', () => {
  assert(timingSafeEqualHex('abcd', 'abcd'));
  assertFalse(timingSafeEqualHex('abcd', 'abce'));
  assertFalse(timingSafeEqualHex('abcd', 'abc'));
});

Deno.test('bearerToken extracts the token or returns null', () => {
  const ok = new Request('http://x', { headers: { authorization: 'Bearer abc.def' } });
  assertEquals(bearerToken(ok), 'abc.def');
  assertEquals(bearerToken(new Request('http://x')), null);
  assertEquals(
    bearerToken(new Request('http://x', { headers: { authorization: 'Basic abc' } })),
    null,
  );
});

Deno.test('base64url has no padding and no +/ characters', () => {
  const out = base64url(new Uint8Array([251, 255, 191]));
  assertFalse(/[+/=]/.test(out));
});
