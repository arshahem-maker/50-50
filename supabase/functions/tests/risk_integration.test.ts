/**
 * Risk audit end to end: every real evaluation writes one risk_checks row, and probes are marked.
 * Runs in the functions CI job against the local stack (AW_INTEGRATION=1). Skipped otherwise.
 * The fail-closed path (remote unreachable) is covered by risk-client.test.ts; it needs a function env
 * change, so it is verified live in Phase 5, not here.
 */
import { assertEquals, assertExists } from 'jsr:@std/assert@^1';

const enabled = Deno.env.get('AW_INTEGRATION') === '1';
const API = Deno.env.get('AW_API_URL') ?? 'http://127.0.0.1:54321';
const ANON = Deno.env.get('AW_ANON_KEY') ?? '';
const SERVICE = Deno.env.get('AW_SERVICE_KEY') ?? '';

async function userJwt(): Promise<string> {
  const res = await fetch(`${API}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'demo@agentwallet.test', password: 'demo-local-only' }),
  });
  const body = await res.json();
  assertExists(body.access_token, 'demo user sign-in failed');
  return body.access_token;
}

async function call(
  path: string,
  init: RequestInit & { agentKey?: string; jwt?: string; idem?: string } = {},
) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (init.agentKey) headers.authorization = `Bearer ${init.agentKey}`;
  if (init.jwt) headers.authorization = `Bearer ${init.jwt}`;
  if (init.idem) headers['idempotency-key'] = init.idem;
  const res = await fetch(`${API}/functions/v1/${path}`, { ...init, headers });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

/** Counts risk_checks rows through the service-role REST endpoint, which bypasses RLS. */
async function countChecks(query: string): Promise<number> {
  const res = await fetch(`${API}/rest/v1/risk_checks?select=id&${query}`, {
    headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}`, prefer: 'count=exact' },
  });
  const range = res.headers.get('content-range') ?? '0-0/0';
  return Number(range.split('/')[1] ?? 0);
}

Deno.test({
  name: 'integration: a purchase writes exactly one risk check; probes are marked and excluded from checks',
  ignore: !enabled,
  async fn() {
    const jwt = await userJwt();
    const created = await call('human-api/agents', {
      method: 'POST',
      jwt,
      body: JSON.stringify({ name: 'risk-it-agent' }),
    });
    assertEquals(created.status, 201);
    const agentKey: string = created.body.apiKey;

    const mandate = await call('agent-api/v1/mandates', {
      method: 'POST',
      agentKey,
      body: JSON.stringify({ intentText: 'weekly groceries under 60', maxCents: 6000 }),
    });
    assertEquals(mandate.status, 201);
    const offers = await call('agent-api/v1/offers?intent=groceries&limit=20', { agentKey });
    const basket = offers.body.offers.find(
      (o: { title: string }) => o.title === 'Weekly grocery basket',
    );
    assertExists(basket);

    const before = await countChecks('is_probe=eq.false&source=eq.stub');
    const idem = crypto.randomUUID();
    const purchase = await call('agent-api/v1/purchases', {
      method: 'POST',
      agentKey,
      idem,
      body: JSON.stringify({ mandateId: mandate.body.mandateId, offerId: basket.offerId }),
    });
    assertEquals(purchase.status, 201);
    const after = await countChecks('is_probe=eq.false&source=eq.stub');
    assertEquals(after - before, 1, 'exactly one audit row for one evaluation');

    // A replay returns the stored result and does not evaluate risk again.
    const replay = await call('agent-api/v1/purchases', {
      method: 'POST',
      agentKey,
      idem,
      body: JSON.stringify({ mandateId: mandate.body.mandateId, offerId: basket.offerId }),
    });
    assertEquals(replay.status, 200);
    assertEquals(await countChecks('is_probe=eq.false&source=eq.stub'), after);

    // Probes are recorded, marked, and never appear in the checks list.
    const probesBefore = await countChecks('is_probe=eq.true');
    const probe = await call('human-api/risk/probe', { method: 'POST', jwt });
    assertEquals(probe.status, 200);
    assertEquals(probe.body.source, 'stub');
    assertEquals(await countChecks('is_probe=eq.true') - probesBefore, 1, 'probe is recorded once');
    const list = await call('human-api/risk/checks?limit=100', { jwt });
    assertEquals(list.status, 200);
    assertEquals(list.body.items.some((r: { isProbe: boolean }) => r.isProbe), false);
  },
});
