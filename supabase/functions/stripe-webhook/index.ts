import Stripe from 'npm:stripe@23.2.0';
import { AgentWalletError } from '@agent-wallet/core';

import { requireEnv } from '../_shared/env.ts';
import { errorResponse, json, preflight } from '../_shared/http.ts';
import { log } from '../_shared/logger.ts';
import { activateFunding, sepaLast4 } from '../_shared/funding.ts';
import { stripeClient } from '../_shared/stripe.ts';
import { adminClient } from '../_shared/supabase.ts';

/**
 * Stripe webhook. Verifies the signature with the Web Crypto provider, then records each event id once.
 * A replayed event is a no-op (MASTER §3.8, idempotent by event id).
 */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();
  try {
    if (req.method !== 'POST') throw new AgentWalletError('NOT_FOUND', 'Use POST');
    const signature = req.headers.get('stripe-signature');
    if (signature === null) throw new AgentWalletError('UNAUTHORIZED', 'Missing Stripe signature');
    const body = await req.text();

    const stripe = stripeClient();
    let event: Stripe.Event;
    try {
      event = await stripe.webhooks.constructEventAsync(
        body,
        signature,
        requireEnv('STRIPE_WEBHOOK_SECRET'),
        undefined,
        Stripe.createSubtleCryptoProvider(),
      );
    } catch {
      log('warn', 'webhook.bad_signature');
      throw new AgentWalletError('UNAUTHORIZED', 'Invalid signature');
    }

    const admin = adminClient();
    // Dedupe on processed_at, not on row existence: a row left unprocessed by a failed attempt must
    // be re-driven when Stripe redelivers, otherwise the event is dropped permanently.
    const { data: existing, error: lookupErr } = await admin
      .from('stripe_events')
      .select('processed_at')
      .eq('id', event.id)
      .maybeSingle();
    if (lookupErr !== null) throw new Error(`event lookup: ${lookupErr.message}`);
    if (existing !== null && existing.processed_at !== null) {
      return json({ received: true, duplicate: true });
    }
    if (existing === null) {
      const { error: insertErr } = await admin
        .from('stripe_events')
        .insert({ id: event.id, type: event.type });
      if (insertErr !== null) {
        // Another delivery inserted the row first and may still be running: fail so Stripe retries.
        if (insertErr.code === '23505') throw new Error('event already in progress');
        throw new Error(`event record: ${insertErr.message}`);
      }
    }

    // handle() must be idempotent: settle and activation both no-op on already-applied state.
    await handle(admin, stripe, event);
    const { error: markErr } = await admin
      .from('stripe_events')
      .update({ processed_at: new Date().toISOString() })
      .eq('id', event.id);
    if (markErr !== null) throw new Error(`event mark: ${markErr.message}`);
    return json({ received: true });
  } catch (err) {
    return errorResponse(err);
  }
});

// deno-lint-ignore no-explicit-any
async function handle(admin: any, stripe: Stripe, event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case 'setup_intent.succeeded': {
      const si = event.data.object as Stripe.SetupIntent;
      const userId = si.metadata?.user_id;
      const customerId = typeof si.customer === 'string' ? si.customer : si.customer?.id;
      const pmId =
        typeof si.payment_method === 'string' ? si.payment_method : si.payment_method?.id;
      if (userId && customerId && pmId) {
        await activateFunding(admin, userId, customerId, pmId, await sepaLast4(stripe, pmId));
      }
      return;
    }
    case 'payment_intent.succeeded':
    case 'payment_intent.payment_failed': {
      const pi = event.data.object as Stripe.PaymentIntent;
      if (pi.metadata?.kind !== 'topup') return; // purchase charges settle inside wallet_purchase
      const success = event.type === 'payment_intent.succeeded';
      const { error } = await admin.rpc('wallet_topup_settle', {
        p_stripe_ref: pi.id,
        p_success: success,
      });
      if (error !== null) throw new Error(`topup settle: ${error.message}`);
      return;
    }
    case 'mandate.updated': {
      log('info', 'mandate.updated', { type: event.type });
      return;
    }
    default:
      return;
  }
}
