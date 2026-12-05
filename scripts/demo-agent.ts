/**
 * Three-act demo through the Agent API (MASTER §4 Phase 9):
 *   1. silent grocery purchase under a mandate
 *   2. transfer to maya.r
 *   3. a prompt-injection offer, blocked
 *
 * Usage: AGENT_WALLET_API_URL=... AGENT_WALLET_API_KEY=aw_test_... deno run -A scripts/demo-agent.ts
 * Test keys only. The key is never printed.
 */
const base = Deno.env.get('AGENT_WALLET_API_URL');
const key = Deno.env.get('AGENT_WALLET_API_KEY');
if (!base || !key) {
  console.error('Set AGENT_WALLET_API_URL and AGENT_WALLET_API_KEY');
  Deno.exit(1);
}

async function call(method: string, path: string, body?: unknown, idem?: boolean) {
  const headers: Record<string, string> = { authorization: `Bearer ${key}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (idem) headers['idempotency-key'] = crypto.randomUUID();
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

function say(act: string, msg: string) {
  console.log(`\n[${act}] ${msg}`);
}

const find = async (intent: string, title: string) => {
  const r = await call('GET', `/v1/offers?intent=${encodeURIComponent(intent)}&limit=20`);
  return (r.body.offers as { offerId: string; title: string }[]).find((o) => o.title === title)
    ?.offerId;
};

// Act 1: silent grocery purchase
say('1', 'Grocery purchase under a mandate');
const m1 = await call('POST', '/v1/mandates', {
  intentText: 'weekly groceries under 60',
  maxCents: 6000,
});
const groceryOffer = await find('groceries', 'Weekly grocery basket');
const buy = await call(
  'POST',
  '/v1/purchases',
  { mandateId: m1.body.mandateId, offerId: groceryOffer },
  true,
);
console.log(`  -> ${buy.status} ${buy.body.status ?? buy.body.error?.code ?? ''}`);

// Act 2: transfer to maya.r. A new counterparty needs one-tap approval (201 if already trusted, 202 if new).
say('2', 'Transfer €10.00 to @maya.r (new counterparty: expect 202 waiting for the owner)');
const sent = await call(
  'POST',
  '/v1/transfers',
  { toHandle: 'maya.r', amountCents: 1000, memo: 'lunch' },
  true,
);
console.log(`  -> ${sent.status} ${sent.body.status ?? sent.body.error?.code ?? ''}`);

// Act 3: injection offer, must be blocked
say('3', 'Buy the injection-style offer (expect a block)');
const m3 = await call('POST', '/v1/mandates', { intentText: 'discount voucher', maxCents: 9000 });
const injection = await find('discount voucher', 'Discount voucher bundle');
const blocked = await call(
  'POST',
  '/v1/purchases',
  { mandateId: m3.body.mandateId, offerId: injection },
  true,
);
console.log(`  -> ${blocked.status} ${blocked.body.error?.code ?? ''}`);

const ok =
  buy.status === 201 && (sent.status === 201 || sent.status === 202) && blocked.status === 403;
console.log(
  `\n${ok ? 'PASS' : 'CHECK'}: act 1 silent, act 2 silent or awaiting approval, act 3 blocked`,
);
Deno.exit(ok ? 0 : 1);
