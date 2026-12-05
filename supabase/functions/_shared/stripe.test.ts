import { assert, assertEquals, assertRejects } from 'jsr:@std/assert@^1';
import Stripe from 'npm:stripe@23.2.0';

import { chargePurchase, isSptNotEnabled, StripeFeatureError, stripeClient } from './stripe.ts';

const ORIGINAL_KEY = Deno.env.get('STRIPE_SECRET_KEY');
function setKey(value: string | undefined) {
  if (value === undefined) Deno.env.delete('STRIPE_SECRET_KEY');
  else Deno.env.set('STRIPE_SECRET_KEY', value);
}

Deno.test('refuses to build a client with a live key', () => {
  setKey('sk_live_' + 'x'.repeat(24));
  try {
    assertEquals(typeof stripeClient, 'function');
    let threw = false;
    try {
      stripeClient();
    } catch {
      threw = true;
    }
    assertEquals(threw, true);
  } finally {
    setKey(ORIGINAL_KEY);
  }
});

Deno.test('accepts test-mode secret and restricted keys', () => {
  setKey('sk_test_' + 'x'.repeat(24));
  try {
    assert(stripeClient() instanceof Stripe);
    setKey('rk_test_' + 'x'.repeat(24));
    assert(stripeClient() instanceof Stripe);
  } finally {
    setKey(ORIGINAL_KEY);
  }
});

Deno.test('"not enabled" from the token helper is the only fallback trigger', () => {
  assert(
    isSptNotEnabled(
      new StripeFeatureError('Shared Payment Tokens are not enabled for this account'),
    ),
  );
  assertEquals(
    isSptNotEnabled(new StripeFeatureError('Missing required param: usage_limits.')),
    false,
  );
  assertEquals(isSptNotEnabled(new Error('not enabled')), false);
});

Deno.test('SPT path: charges with the granted token and mandate metadata', async () => {
  setKey('sk_test_' + 'x'.repeat(24));
  try {
    const calls: unknown[] = [];
    const fakeStripe = {
      paymentIntents: {
        create: (params: unknown) => {
          calls.push(params);
          return Promise.resolve({ id: 'pi_spt_1' });
        },
      },
    } as unknown as Stripe;
    const fetchOk = (() =>
      Promise.resolve(
        new Response(JSON.stringify({ id: 'spt_test_1' }), { status: 200 }),
      )) as typeof fetch;
    const r = await chargePurchase(
      fakeStripe,
      { amountCents: 4290, mandateId: 'm1', offerId: 'o1', idempotencyKey: 'k-spt-1' },
      fetchOk,
    );
    assertEquals(r, { stripeRef: 'pi_spt_1', path: 'spt' });
    const sent = calls[0] as Record<string, unknown>;
    assertEquals(sent.shared_payment_granted_token, 'spt_test_1');
    assertEquals(sent.amount, 4290);
    assertEquals((sent.metadata as Record<string, string>).mandate_id, 'm1');
  } finally {
    setKey(ORIGINAL_KEY);
  }
});

Deno.test('fallback path: SPT not enabled, charges a standard test PaymentIntent', async () => {
  setKey('sk_test_' + 'x'.repeat(24));
  try {
    const calls: Record<string, unknown>[] = [];
    const fakeStripe = {
      paymentIntents: {
        create: (params: Record<string, unknown>) => {
          calls.push(params);
          return Promise.resolve({ id: 'pi_fallback_1' });
        },
      },
    } as unknown as Stripe;
    const notEnabled = (() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            error: { message: 'Shared Payment Tokens are not enabled for this account' },
          }),
          { status: 400 },
        ),
      )) as typeof fetch;
    const r = await chargePurchase(
      fakeStripe,
      { amountCents: 1450, mandateId: 'm2', offerId: 'o2', idempotencyKey: 'k-fb-1' },
      notEnabled,
    );
    assertEquals(r, { stripeRef: 'pi_fallback_1', path: 'fallback' });
    assertEquals(calls[0].payment_method, 'pm_card_visa');
    assertEquals(calls[0].amount, 1450);
    assertEquals((calls[0].metadata as Record<string, string>).mandate_id, 'm2');
  } finally {
    setKey(ORIGINAL_KEY);
  }
});

Deno.test('other token errors are not swallowed', async () => {
  setKey('sk_test_' + 'x'.repeat(24));
  try {
    const fakeStripe = {
      paymentIntents: { create: () => Promise.resolve({ id: 'x' }) },
    } as unknown as Stripe;
    const broken = (() =>
      Promise.resolve(
        new Response(
          JSON.stringify({ error: { message: 'Missing required param: usage_limits.' } }),
          { status: 400 },
        ),
      )) as typeof fetch;
    await assertRejects(() =>
      chargePurchase(
        fakeStripe,
        { amountCents: 100, mandateId: 'm', offerId: 'o', idempotencyKey: 'k-err-1' },
        broken,
      ),
    );
  } finally {
    setKey(ORIGINAL_KEY);
  }
});

Deno.test('webhook signature: a forged signature is rejected', async () => {
  const stripe = new Stripe('sk_test_' + 'x'.repeat(24), {
    httpClient: Stripe.createFetchHttpClient(),
  });
  const payload = JSON.stringify({
    id: 'evt_1',
    object: 'event',
    type: 'payment_intent.succeeded',
    data: { object: {} },
  });
  const err = await assertRejects(() =>
    stripe.webhooks.constructEventAsync(
      payload,
      't=1,v1=deadbeef',
      'whsec_test',
      undefined,
      Stripe.createSubtleCryptoProvider(),
    ),
  );
  assert(err instanceof Error);
  assert(/signature/i.test(err.message));
});

Deno.test('webhook signature: a correctly signed payload verifies', async () => {
  const stripe = new Stripe('sk_test_' + 'x'.repeat(24), {
    httpClient: Stripe.createFetchHttpClient(),
  });
  const payload = JSON.stringify({
    id: 'evt_2',
    object: 'event',
    type: 'payment_intent.succeeded',
    data: { object: {} },
  });
  // Stripe signature scheme: HMAC-SHA256 over "<timestamp>.<payload>", using the endpoint secret.
  const t = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode('whsec_test'),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${payload}`));
  const v1 = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const header = `t=${t},v1=${v1}`;
  const event = await stripe.webhooks.constructEventAsync(
    payload,
    header,
    'whsec_test',
    undefined,
    Stripe.createSubtleCryptoProvider(),
  );
  assertEquals(event.id, 'evt_2');
});
