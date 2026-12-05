import { AgentWalletError } from '@agent-wallet/core';
import type Stripe from 'npm:stripe@23.2.0';

import { log } from './logger.ts';
import { topupAllowed, type TopupPolicy } from './topup.ts';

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

  const { data: policy } = await admin
    .from('topup_policies')
    .select('*')
    .eq('user_id', params.userId)
    .single();
  const { data: wallet } = await admin
    .from('wallets')
    .select('pending_cents')
    .eq('user_id', params.userId)
    .single();
  const startOfDay = startOfRomeDay(new Date());
  const { count } = await admin
    .from('ledger_entries')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', params.userId)
    .eq('kind', 'topup')
    .neq('status', 'failed')
    .gte('created_at', startOfDay.toISOString());

  const policyView: TopupPolicy = {
    mode: policy.mode,
    thresholdCents: Number(policy.threshold_cents),
    amountCents: Number(policy.amount_cents),
    maxPerDay: Number(policy.max_per_day),
    unsettledCapCents: Number(policy.unsettled_cap_cents),
    weekday: policy.weekday,
  };
  const gate = topupAllowed(
    {
      amountCents: params.amountCents,
      unsettledCapCents: policyView.unsettledCapCents,
      maxPerDay: policyView.maxPerDay,
    },
    { pendingCents: Number(wallet.pending_cents), topupsToday: count ?? 0 },
  );
  if (!gate.ok) {
    throw new AgentWalletError('DAILY_CAP', `Top-up not allowed: ${gate.reason}`, {
      reason: gate.reason,
    });
  }

  const pi = await stripe.paymentIntents.create(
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

  const { error } = await admin.rpc('wallet_topup_pending', {
    p_user: params.userId,
    p_amount: params.amountCents,
    p_stripe_ref: pi.id,
  });
  if (error !== null) throw new Error(`topup pending: ${error.message}`);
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
