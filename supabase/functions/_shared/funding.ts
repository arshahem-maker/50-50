import { AgentWalletError } from '@agent-wallet/core';
import type Stripe from 'npm:stripe@23.2.0';

import { log } from './logger.ts';
import { mapMoneyError } from './db.ts';

// deno-lint-ignore no-explicit-any
type Admin = any;

/** Turns a confirmed SetupIntent into an active funding source. Only one active per user. */
export async function activateFunding(
  admin: Admin,
  userId: string,
  customerId: string,
  pmId: string,
  last4: string | null,
) {
  const { error: deactivate } = await admin
    .from('funding_sources')
    .update({ mandate_status: 'inactive' })
    .eq('user_id', userId)
    .eq('mandate_status', 'active');
  if (deactivate !== null) throw new Error(`deactivate funding: ${deactivate.message}`);
  const { error } = await admin
    .from('funding_sources')
    .update({
      mandate_status: 'active',
      stripe_payment_method_id: pmId,
      iban_last4: last4,
      stripe_customer_id: customerId,
    })
    .eq('user_id', userId)
    .eq('stripe_customer_id', customerId);
  if (error !== null) throw new Error(`activate funding: ${error.message}`);
}

export async function sepaLast4(stripe: Stripe, pmId: string): Promise<string | null> {
  const pm = await stripe.paymentMethods.retrieve(pmId);
  return pm.sepa_debit?.last4 ?? null;
}

/**
 * Creates a top-up: a SEPA PaymentIntent (off-session, saved mandate). Recorded as pending; the balance only
 * changes when the webhook settles it. Enforces the unsettled cap and the per-day count first.
 */
export async function runTopup(
  admin: Admin,
  stripe: Stripe,
  params: {
    userId: string;
    amountCents: number;
    source: 'manual' | 'auto' | 'weekly';
    dayKey: string;
  },
): Promise<{ stripeRef: string; status: string }> {
  const { data: fund, error: fundErr } = await admin
    .from('funding_sources')
    .select('stripe_customer_id, stripe_payment_method_id')
    .eq('user_id', params.userId)
    .eq('mandate_status', 'active')
    .maybeSingle();
  if (fundErr !== null) throw new Error(`funding lookup: ${fundErr.message}`);
  if (fund === null || !fund.stripe_payment_method_id) {
    throw new AgentWalletError('FORBIDDEN', 'Connect a bank account before topping up');
  }

  const { data: policy, error: policyErr } = await admin
    .from('topup_policies')
    .select('*')
    .eq('user_id', params.userId)
    .single();
  if (policyErr !== null) throw new Error(`topup policy: ${policyErr.message}`);

  // Reserve first, under the wallet lock: the cap check and the pending row are one atomic step, so
  // concurrent top-ups cannot both pass the cap. The reservation is released if Stripe fails.
  const { data: ledgerId, error: reserveErr } = await admin.rpc('wallet_topup_reserve', {
    p_user: params.userId,
    p_amount: params.amountCents,
    p_unsettled_cap: Number(policy.unsettled_cap_cents),
    p_max_per_day: Number(policy.max_per_day),
    p_day_start: startOfRomeDay(new Date()).toISOString(),
  });
  if (reserveErr !== null) throw mapMoneyError(reserveErr);

  let pi: Stripe.PaymentIntent;
  try {
    pi = await stripe.paymentIntents.create(
      {
        amount: params.amountCents,
        currency: 'eur',
        customer: fund.stripe_customer_id as string,
        payment_method: fund.stripe_payment_method_id,
        off_session: true,
        confirm: true,
        metadata: { kind: 'topup', user_id: params.userId, source: params.source },
      },
      {
        idempotencyKey: `topup-${params.userId}-${params.dayKey}-${params.source}-${params.amountCents}`,
      },
    );
  } catch (err) {
    // No PaymentIntent exists, so nothing can be charged: release the reservation.
    await admin.rpc('wallet_topup_cancel', { p_ledger: ledgerId });
    throw err;
  }

  const { error: attachErr } = await admin.rpc('wallet_topup_attach_ref', {
    p_ledger: ledgerId,
    p_stripe_ref: pi.id,
  });
  if (attachErr !== null) {
    // The PaymentIntent exists. Its webhook will retry until the reference is recorded. Log for reconciliation.
    log('error', 'topup.attach_failed', { stripeRef: pi.id, message: attachErr.message });
    throw new Error(`topup attach: ${attachErr.message}`);
  }
  log('info', 'topup.created', { source: params.source, status: pi.status });
  return { stripeRef: pi.id, status: pi.status };
}

/** Start of today in Europe/Rome, as a UTC instant. */
export function startOfRomeDay(now: Date): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const [y, m, d] = parts.split('-').map(Number);
  const probe = Date.UTC(y, m - 1, d);
  const offsetHours = Number(
    new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Rome', timeZoneName: 'shortOffset' })
      .format(new Date(probe))
      .match(/GMT([+-]\d+)/)?.[1] ?? '+1',
  );
  return new Date(probe - offsetHours * 3600_000);
}
