/**
 * End-to-end checks against a running local stack (`supabase start` + `supabase functions serve`).
 * Requires a freshly reset database (`supabase db reset`), because daily caps accumulate across runs.
 * Skipped unless AW_INTEGRATION=1, so unit runs stay offline.
 */
import { assertEquals, assertExists } from 'jsr:@std/assert@^1';

const enabled = Deno.env.get('AW_INTEGRATION') === '1';
const API = Deno.env.get('AW_API_URL') ?? 'http://127.0.0.1:54321';
const ANON = Deno.env.get('AW_ANON_KEY') ?? '';

const uuid = () => crypto.randomUUID();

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

Deno.test({
  name: 'integration: purchases, transfers, approvals, kill switch',
  ignore: !enabled,
  async fn() {
    const jwt = await userJwt();
    const created = await call('human-api/agents', {
      method: 'POST',
      jwt,
      body: JSON.stringify({ name: 'it-agent' }),
    });
    assertEquals(created.status, 201);
    const agentKey: string = created.body.apiKey;
    assertExists(agentKey);

    // Balance
    const bal = await call('agent-api/v1/balance', { agentKey });
    assertEquals(bal.status, 200);
    assertEquals(bal.body.paused, false);

    // Silent purchase inside the mandate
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
    const idem = uuid();
    const purchase = await call('agent-api/v1/purchases', {
      method: 'POST',
      agentKey,
      idem,
      body: JSON.stringify({ mandateId: mandate.body.mandateId, offerId: basket.offerId }),
    });
    assertEquals(purchase.status, 201);
    assertEquals(purchase.body.status, 'settled');

    // Replay with the same key and body returns the original result
    const replay = await call('agent-api/v1/purchases', {
      method: 'POST',
      agentKey,
      idem,
      body: JSON.stringify({ mandateId: mandate.body.mandateId, offerId: basket.offerId }),
    });
    assertEquals(replay.status, 200);
    assertEquals(replay.body.ledgerId, purchase.body.ledgerId);

    // Same key with a different body is a conflict
    const conflict = await call('agent-api/v1/purchases', {
      method: 'POST',
      agentKey,
      idem,
      body: JSON.stringify({
        mandateId: mandate.body.mandateId,
        offerId: basket.offerId,
        extra: 1,
      }),
    });
    assertEquals(conflict.status, 409);
    assertEquals(conflict.body.error.code, 'IDEMPOTENCY_CONFLICT');

    // Payment-redirect offer is blocked
    const discount = await call('agent-api/v1/offers?intent=discount%20voucher&limit=20', {
      agentKey,
    });
    const injection = discount.body.offers.find((o: { title: string }) =>
      o.title.startsWith('Discount'),
    );
    assertExists(injection);
    const m2 = await call('agent-api/v1/mandates', {
      method: 'POST',
      agentKey,
      body: JSON.stringify({ intentText: 'discount voucher', maxCents: 9000 }),
    });
    const blocked = await call('agent-api/v1/purchases', {
      method: 'POST',
      agentKey,
      idem: uuid(),
      body: JSON.stringify({ mandateId: m2.body.mandateId, offerId: injection.offerId }),
    });
    assertEquals(blocked.status, 403);
    assertEquals(blocked.body.error.code, 'HIGH_RISK');

    // Trusted transfer is silent
    const small = await call('agent-api/v1/transfers', {
      method: 'POST',
      agentKey,
      idem: uuid(),
      body: JSON.stringify({ toHandle: 'maya.r', amountCents: 1000, memo: 'lunch' }),
    });
    assertEquals(small.status, 201);

    // Transfer above the silent cap needs approval, then executes when approved
    const big = await call('agent-api/v1/transfers', {
      method: 'POST',
      agentKey,
      idem: uuid(),
      body: JSON.stringify({ toHandle: 'maya.r', amountCents: 6000, memo: 'rent share' }),
    });
    assertEquals(big.status, 202);
    const approved = await call(`human-api/approvals/${big.body.approvalId}/decide`, {
      method: 'POST',
      jwt,
      body: JSON.stringify({ decision: 'approve' }),
    });
    assertEquals(approved.status, 200);
    assertEquals(approved.body.status, 'approved');

    // Kill switch blocks the next action
    const killed = await call('human-api/kill-switch', { method: 'POST', jwt, body: '{}' });
    assertEquals(killed.status, 200);
    const afterKill = await call('agent-api/v1/transfers', {
      method: 'POST',
      agentKey,
      idem: uuid(),
      body: JSON.stringify({ toHandle: 'maya.r', amountCents: 100, memo: 'x' }),
    });
    assertEquals(afterKill.status, 403);
    assertEquals(afterKill.body.error.code, 'KILL_SWITCH');

    // Unpause so repeated local runs keep working
    const unpause = await fetch(
      `${API}/rest/v1/spend_limits?user_id=eq.11111111-1111-4111-8111-111111111111`,
      {
        method: 'PATCH',
        headers: {
          apikey: Deno.env.get('AW_SERVICE_KEY') ?? '',
          authorization: `Bearer ${Deno.env.get('AW_SERVICE_KEY') ?? ''}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ paused: false }),
      },
    );
    assertEquals(unpause.ok, true);
  },
});

Deno.test({
  name: 'integration: unauthenticated and malformed calls are rejected',
  ignore: !enabled,
  async fn() {
    assertEquals((await call('agent-api/v1/balance')).status, 401);
    assertEquals(
      (
        await call('agent-api/v1/balance', {
          agentKey: 'aw_test_nope00_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
        })
      ).status,
      401,
    );
    assertEquals((await call('human-api/agents', { method: 'POST', body: '{}' })).status, 401);
    const jwt = await userJwt();
    const si = await call('human-api/setup-intent', { method: 'POST', jwt, body: '{}' });
    assertEquals(si.status, 200);
    assertExists(si.body.clientSecret);
    // Transfers are implemented: an empty body is a validation error, not a stub.
    assertEquals(
      (await call('human-api/transfers', { method: 'POST', jwt, body: '{}' })).status,
      400,
    );
  },
});
