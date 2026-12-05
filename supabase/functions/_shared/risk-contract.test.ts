/**
 * Contract conformance: a recorded checkout-guard response is accepted by the real scoreRisk() validator,
 * and malformed responses fail closed. Keeps the website and the model service honest about the same contract.
 */
import { assertEquals, assertGreaterOrEqual } from 'jsr:@std/assert@^1';

import { scoreRisk } from './risk-client.ts';
import { THRESHOLDS, type RiskRequest } from '@agent-wallet/core';

const req: RiskRequest = {
  userId: '11111111-1111-4111-8111-111111111111',
  agentId: 'ab000000-0000-4000-8000-000000000001',
  action: 'purchase',
  amountCents: 2500,
  currency: 'EUR',
  intentText: 'weekly groceries',
  recent: { count24h: 1, sum24hCents: 2000, avgTicketCents: 2000, count10min: 0 },
};

/** A response recorded from checkout-guard's /risk/score for a normal purchase (shape per docs/risk-contract.md). */
const RECORDED_OK = {
  score: 0.123,
  reasons: ['NEW_MERCHANT_FOR_USER'],
  modelVersion: 'checkout-guard-1 (lgbm+personal)',
};

function withRemote(body: unknown, status = 200) {
  Deno.env.set('RISK_MODEL_URL', 'http://remote.test/risk/score');
  const fakeFetch = (() =>
    Promise.resolve(
      new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    )) as typeof fetch;
  return scoreRisk(req, fakeFetch);
}

Deno.test('accepts a recorded checkout-guard response as remote', async () => {
  const r = await withRemote(RECORDED_OK);
  assertEquals(r.source, 'remote');
  assertEquals(r.score, RECORDED_OK.score);
  assertEquals(r.modelVersion, RECORDED_OK.modelVersion);
  assertEquals(r.reasons, RECORDED_OK.reasons);
});

Deno.test('a score above 1 fails closed', async () => {
  const r = await withRemote({ ...RECORDED_OK, score: 1.2 });
  assertEquals(r.source, 'fallback');
  assertGreaterOrEqual(r.score, THRESHOLDS.riskOneTap);
  assertEquals(r.reasons.includes('RISK_SERVICE_UNAVAILABLE'), true);
});

Deno.test('a missing modelVersion fails closed', async () => {
  const { modelVersion: _omitted, ...body } = RECORDED_OK;
  const r = await withRemote(body);
  assertEquals(r.source, 'fallback');
});

Deno.test('more than 20 reasons fails closed', async () => {
  const reasons = Array.from({ length: 21 }, (_, i) => `R_${i}`);
  const r = await withRemote({ ...RECORDED_OK, reasons });
  assertEquals(r.source, 'fallback');
});

Deno.test('a non-JSON body fails closed', async () => {
  const r = await withRemote('<html>gateway</html>', 502);
  assertEquals(r.source, 'fallback');
});

Deno.test('every answer carries a measured latency', async () => {
  const ok = await withRemote(RECORDED_OK);
  assertGreaterOrEqual(ok.latencyMs, 0);
  Deno.env.delete('RISK_MODEL_URL');
  const stub = await scoreRisk(req);
  assertGreaterOrEqual(stub.latencyMs, 0);
});
