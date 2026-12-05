import { assertEquals, assertGreater, assertLess } from 'jsr:@std/assert@^1';

import { scoreRisk, RISK_TIMEOUT_MS } from './risk-client.ts';
import type { RiskRequest } from '@agent-wallet/core';

const req: RiskRequest = {
  userId: '11111111-1111-4111-8111-111111111111',
  agentId: 'ab000000-0000-4000-8000-000000000001',
  action: 'purchase',
  amountCents: 1000,
  currency: 'EUR',
  intentText: 'groceries',
  recent: { count24h: 0, sum24hCents: 0, avgTicketCents: 0 },
};

Deno.test('uses the rules stub when no RISK_MODEL_URL is configured', async () => {
  Deno.env.delete('RISK_MODEL_URL');
  const r = await scoreRisk(req);
  assertEquals(r.source, 'stub');
  assertEquals(r.modelVersion, 'rules-stub-1');
});

Deno.test('accepts a valid remote response', async () => {
  Deno.env.set('RISK_MODEL_URL', 'http://remote.test/score');
  const fakeFetch = (() =>
    Promise.resolve(
      new Response(JSON.stringify({ score: 0.12, reasons: ['X'], modelVersion: 'm-1' }), {
        headers: { 'content-type': 'application/json' },
      }),
    )) as typeof fetch;
  const r = await scoreRisk(req, fakeFetch);
  assertEquals(r.source, 'remote');
  assertEquals(r.score, 0.12);
  Deno.env.delete('RISK_MODEL_URL');
});

Deno.test('fails closed on an invalid remote body: at least one-tap, reason added', async () => {
  Deno.env.set('RISK_MODEL_URL', 'http://remote.test/score');
  const badFetch = (() => Promise.resolve(new Response('{"score": 9}'))) as typeof fetch;
  const r = await scoreRisk(req, badFetch);
  assertEquals(r.source, 'fallback');
  assertGreater(r.score, 0.34);
  assertEquals(r.reasons.includes('RISK_SERVICE_UNAVAILABLE'), true);
  Deno.env.delete('RISK_MODEL_URL');
});

Deno.test('fails closed when the remote model hangs past the 1500 ms timeout', async () => {
  const server = Deno.serve({ port: 0, onListen: () => {} }, async () => {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    return new Response('{}');
  });
  const port = (server.addr as Deno.NetAddr).port;
  Deno.env.set('RISK_MODEL_URL', `http://127.0.0.1:${port}/score`);
  const started = performance.now();
  try {
    const r = await scoreRisk(req);
    const elapsed = performance.now() - started;
    assertEquals(r.source, 'fallback');
    assertEquals(r.reasons.includes('RISK_SERVICE_UNAVAILABLE'), true);
    assertLess(elapsed, RISK_TIMEOUT_MS + 1000);
  } finally {
    Deno.env.delete('RISK_MODEL_URL');
    await server.shutdown();
  }
});
