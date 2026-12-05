import Stripe from 'npm:stripe@23.2.0';

import { requireEnv } from './env.ts';
import { log } from './logger.ts';

export const TEST_KEY_PREFIXES = ['sk_test_', 'rk_test_'] as const;

/** Stripe client. Refuses any key that is not a test-mode key (MASTER §2.4: test mode only). */
export function stripeClient(): Stripe {
  const key = requireEnv('STRIPE_SECRET_KEY');
  if (!TEST_KEY_PREFIXES.some((p) => key.startsWith(p))) {
    throw new Error('Refusing to start: STRIPE_SECRET_KEY is not a test-mode key');
  }
  return new Stripe(key, { httpClient: Stripe.createFetchHttpClient() });
}

export function isTestMode(): boolean {
  const key = Deno.env.get('STRIPE_SECRET_KEY') ?? '';
  return TEST_KEY_PREFIXES.some((p) => key.startsWith(p));
}

export interface PurchaseCharge {
  stripeRef: string;
  path: 'spt' | 'fallback';
}

/**
 * Charges a purchase. MASTER §3.8: attempt a Shared Payment Token first. If the feature is not enabled for
 * the account, fall back to a standard test PaymentIntent on the platform account. Either way the charge is
 * capped at the mandate amount, and the mandate id is written to metadata.
 *
 * Shared Payment Tokens are minted here with the test helper, which only exists in test mode, so this
 * adapter refuses to run in live mode. The path taken is recorded in the ledger stripe_ref.
 */
export async function chargePurchase(
  stripe: Stripe,
  params: { amountCents: number; mandateId: string; offerId: string; idempotencyKey: string },
  fetchImpl: typeof fetch = fetch,
): Promise<PurchaseCharge> {
  if (!isTestMode()) {
    throw new Error('Purchase adapter is test-mode only');
  }
  if (!Number.isSafeInteger(params.amountCents) || params.amountCents <= 0) {
    throw new Error('amountCents must be a positive integer');
  }
  const metadata = {
    mandate_id: params.mandateId,
    offer_id: params.offerId,
    source: 'agent-wallet',
  };

  try {
    const token = await mintTestSharedPaymentToken(params.amountCents, fetchImpl);
    const pi = await stripe.paymentIntents.create(
      {
        amount: params.amountCents,
        currency: 'eur',
        confirm: true,
        shared_payment_granted_token: token,
        metadata,
        automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
      } as Stripe.PaymentIntentCreateParams,
      { idempotencyKey: `${params.idempotencyKey}-spt` },
    );
    return { stripeRef: pi.id, path: 'spt' };
  } catch (err) {
    if (!isSptNotEnabled(err)) {
      throw err;
    }
    log('warn', 'purchase.spt_unavailable_fallback', { reason: errorMessage(err) });
    const pi = await stripe.paymentIntents.create(
      {
        amount: params.amountCents,
        currency: 'eur',
        payment_method: 'pm_card_visa',
        confirm: true,
        metadata,
        automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
      },
      { idempotencyKey: `${params.idempotencyKey}-fallback` },
    );
    return { stripeRef: pi.id, path: 'fallback' };
  }
}

/** Refund a charge whose wallet debit failed afterwards. Keeps the platform and the wallet consistent. */
export async function refundCharge(
  stripe: Stripe,
  stripeRef: string,
  idempotencyKey: string,
): Promise<void> {
  await stripe.refunds.create(
    { payment_intent: stripeRef },
    { idempotencyKey: `refund-${idempotencyKey}` },
  );
}

export async function mintTestSharedPaymentToken(
  amountCents: number,
  fetchImpl: typeof fetch,
): Promise<string> {
  const key = requireEnv('STRIPE_SECRET_KEY');
  const body = new URLSearchParams({
    payment_method: 'pm_card_visa',
    'usage_limits[currency]': 'eur',
    'usage_limits[max_amount]': String(amountCents),
    'usage_limits[expires_at]': String(Math.floor(Date.now() / 1000) + 900),
  });
  const res = await fetchImpl(
    'https://api.stripe.com/v1/test_helpers/shared_payment/granted_tokens',
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${key}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body,
    },
  );
  const data = (await res.json()) as { id?: string; error?: { code?: string; message?: string } };
  if (!res.ok || data.id === undefined) {
    throw new StripeFeatureError(data.error?.message ?? `granted token failed with ${res.status}`);
  }
  return data.id;
}

export class StripeFeatureError extends Error {}

/** True when the error means the SPT feature is not enabled for this account (MASTER §3.8 fallback trigger). */
export function isSptNotEnabled(err: unknown): boolean {
  if (err instanceof StripeFeatureError) {
    return /not (enabled|available)|shared_payment|feature/i.test(err.message);
  }
  return false;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
