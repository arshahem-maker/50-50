import { assertEquals, assertRejects } from 'jsr:@std/assert@^1';

import { AgentWalletError } from '@agent-wallet/core';

import { PROBE_COOLDOWN_MS, riskChecks, riskProbe, riskStatus, riskSummary } from './risk-api.ts';
import { recordRiskCheck } from './risk-record.ts';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

type Row = Record<string, unknown>;

/** Minimal fake of the supabase-js query builder. Records filters; applies eq and gte for the handlers under test. */
function fakeAdmin(tables: Record<string, Row[]>, opts: { rpcError?: string } = {}) {
  const calls: { table: string; filters: string[] }[] = [];
  const rpcCalls: { name: string; args: Row }[] = [];
  const admin = {
    from(table: string) {
      const filters: string[] = [];
      let rows = [...(tables[table] ?? [])];
      let limit = Infinity;
      const b = {
        select: () => b,
        eq: (col: string, val: unknown) => {
          filters.push(`eq:${col}=${String(val)}`);
          rows = rows.filter((r) => r[col] === val);
          return b;
        },
        gte: (col: string, val: string) => {
          filters.push(`gte:${col}`);
          rows = rows.filter((r) => String(r[col]) >= val);
          return b;
        },
        or: () => {
          filters.push('or');
          return b;
        },
        order: (col: string, o?: { ascending?: boolean }) => {
          const asc = o?.ascending ?? true;
          rows.sort((a, c) => (String(a[col]) < String(c[col]) ? -1 : String(a[col]) > String(c[col]) ? 1 : 0));
          if (!asc) rows.reverse();
          return b;
        },
        limit: (n: number) => {
          limit = n;
          return b;
        },
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (resolve: (v: unknown) => unknown) => {
          calls.push({ table, filters });
          return resolve({ data: rows.slice(0, limit), error: null });
        },
      };
      return b;
    },
    rpc: async (name: string, args: Row) => {
      rpcCalls.push({ name, args });
      return opts.rpcError ? { data: null, error: { message: opts.rpcError } } : { data: 'id', error: null };
    },
  };
  return { admin, calls, rpcCalls };
}

const check = (over: Row): Row => ({
  id: crypto.randomUUID(),
  action: 'purchase',
  amount_cents: 1000,
  score: 0.2,
  reason_codes: [],
  model_version: 'checkout-guard-1',
  source: 'remote',
  latency_ms: 150,
  decision: 'silent',
  is_probe: false,
  created_at: new Date().toISOString(),
  user_id: USER,
  ...over,
});

Deno.test('summary computes totals for the caller only', async () => {
  const { admin, calls } = fakeAdmin({
    risk_checks: [
      check({ decision: 'silent' }),
      check({ decision: 'one_tap', source: 'fail_closed', latency_ms: 1600 }),
      check({ user_id: OTHER, decision: 'blocked' }),
    ],
  });
  const res = await riskSummary(admin, USER, new Request('https://x/risk/summary?days=7'));
  const body = await res.json();
  assertEquals(body.totalChecks, 2);
  assertEquals(body.byDecision.one_tap, 1);
  assertEquals(body.byDecision.blocked, 0);
  assertEquals(body.failClosedCount, 1);
  assertEquals(calls[0]?.filters.includes('eq:user_id=' + USER), true);
});

Deno.test('summary rejects days outside 1 to 90', async () => {
  const { admin } = fakeAdmin({ risk_checks: [] });
  await assertRejects(
    () => riskSummary(admin, USER, new Request('https://x/risk/summary?days=0')),
    AgentWalletError,
  );
  await assertRejects(
    () => riskSummary(admin, USER, new Request('https://x/risk/summary?days=91')),
    AgentWalletError,
  );
});

Deno.test('checks exclude probes and page with a cursor', async () => {
  const rows = [1, 2, 3].map((i) =>
    check({ created_at: new Date(Date.UTC(2026, 11, 5, 12, 0, 10 - i)).toISOString() }),
  );
  const { admin } = fakeAdmin({
    risk_checks: [...rows, check({ is_probe: true, created_at: new Date().toISOString() })],
  });
  const first = await riskChecks(admin, USER, new Request('https://x/risk/checks?limit=2'));
  const page1 = await first.json();
  assertEquals(page1.items.length, 2);
  assertEquals(page1.items.some((r: { isProbe: boolean }) => r.isProbe), false);
  assertEquals(typeof page1.nextCursor, 'string');
});

Deno.test('checks reject malformed cursors and out-of-range limits', async () => {
  const { admin } = fakeAdmin({ risk_checks: [] });
  await assertRejects(
    () => riskChecks(admin, USER, new Request('https://x/risk/checks?cursor=nope')),
    AgentWalletError,
  );
  await assertRejects(
    () => riskChecks(admin, USER, new Request('https://x/risk/checks?limit=101')),
    AgentWalletError,
  );
});

Deno.test('status reports stub mode without the model URL', async () => {
  const { admin } = fakeAdmin({
    risk_checks: [check({ source: 'stub', model_version: 'rules-stub-1' })],
  });
  const body = await (await riskStatus(admin, USER)).json();
  assertEquals(body.mode, 'stub');
  assertEquals(body.state, 'stub');
  assertEquals(JSON.stringify(body).includes('http'), false);
});

Deno.test('probe is rate-limited per user', async () => {
  const now = Date.parse('2026-12-05T12:00:00Z');
  const { admin } = fakeAdmin({
    risk_checks: [check({ is_probe: true, created_at: new Date(now - 5_000).toISOString() })],
  });
  const err = await assertRejects(() => riskProbe(admin, USER, now), AgentWalletError);
  assertEquals(err.code, 'RATE_LIMITED');
});

Deno.test('probe records an is_probe row and does not touch money tables', async () => {
  const now = Date.parse('2026-12-05T12:00:00Z');
  const { admin, rpcCalls } = fakeAdmin({
    risk_checks: [check({ is_probe: true, created_at: new Date(now - PROBE_COOLDOWN_MS - 1000).toISOString() })],
  });
  const res = await riskProbe(admin, USER, now);
  const body = await res.json();
  assertEquals(body.source, 'stub');
  assertEquals(rpcCalls.length, 1);
  assertEquals(rpcCalls[0]?.name, 'record_risk_check');
  assertEquals(rpcCalls[0]?.args.p_is_probe, true);
  assertEquals(rpcCalls.some((c) => c.name.startsWith('wallet_')), false);
});

Deno.test('a failing recorder does not change the scoring result', async () => {
  const { admin } = fakeAdmin({}, { rpcError: 'disk on fire' });
  const assessment = {
    score: 0.42,
    reasons: ['ELEVATED_RISK'],
    modelVersion: 'rules-stub-1',
    source: 'stub' as const,
    latencyMs: 3,
  };
  // Must resolve, never throw, so the payment path keeps its outcome.
  await recordRiskCheck(admin, {
    userId: USER,
    agentId: null,
    action: 'purchase',
    amountCents: 1000,
    assessment,
    decision: 'one_tap',
  });
  assertEquals(assessment.score, 0.42);
});

Deno.test('a recorder that throws synchronously is swallowed', async () => {
  const throwing = { rpc: () => { throw new Error('boom'); } };
  await recordRiskCheck(throwing, {
    userId: USER,
    agentId: null,
    action: 'purchase',
    amountCents: 1,
    assessment: { score: 0, reasons: [], modelVersion: 'x', source: 'stub', latencyMs: 0 },
    decision: 'silent',
  });
});
