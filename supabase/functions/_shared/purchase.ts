import { AgentWalletError, type ReasonCode } from '@agent-wallet/core';
import type Stripe from 'npm:stripe@23.2.0';

import { mapMoneyError } from './db.ts';
import { log } from './logger.ts';
import { chargePurchase, refundCharge } from './stripe.ts';

export interface PurchaseInput {
  userId: string;
  agentId: string;
  mandateId: string;
  offerId: string;
  amountCents: number;
  riskScore: number;
  reasons: ReasonCode[];
  decision: 'silent' | 'one_tap';
  idempotencyKey: string;
  requestHash?: string;
}

/**
 * Executes a purchase: charge first (Stripe, SPT or fallback), then debit the wallet in the same atomic
 * money function. If the wallet debit fails after a successful charge, the charge is refunded, so the
 * platform never keeps money for a purchase that did not happen.
 */
export async function executePurchase(
  admin: unknown,
  stripe: Stripe,
  input: PurchaseInput,
): Promise<{ ledgerId: string; stripeRef: string; path: 'spt' | 'fallback' }> {
  // deno-lint-ignore no-explicit-any
  const db = admin as any;
  // Refuse before any charge if this key is already tied to an unfinished or failed attempt. Charging
  // here would either double-charge or replay a refunded PaymentIntent.
  const { data: prior, error: priorErr } = await db
    .from('idempotency_keys')
    .select('response')
    .eq('key', input.idempotencyKey)
    .maybeSingle();
  if (priorErr !== null) throw new Error(`idempotency lookup: ${priorErr.message}`);
  if (prior !== null && prior.response?.ledger_id === undefined) {
    throw new AgentWalletError(
      'IDEMPOTENCY_CONFLICT',
      'Idempotency-Key is in use by an unfinished or failed attempt; use a new key',
    );
  }

  const charge = await chargePurchase(stripe, {
    amountCents: input.amountCents,
    mandateId: input.mandateId,
    offerId: input.offerId,
    idempotencyKey: input.idempotencyKey,
  });

  const { data, error } = await db.rpc('wallet_purchase', {
    p_user: input.userId,
    p_agent: input.agentId,
    p_mandate: input.mandateId,
    p_amount: input.amountCents,
    p_offer: input.offerId,
    p_risk: input.riskScore,
    p_reasons: input.reasons,
    p_decision: input.decision,
    p_stripe_ref: charge.stripeRef,
    p_idem: input.idempotencyKey,
    p_request_hash: input.requestHash ?? null,
  });

  if (error !== null) {
    // A conflict means this key was already used with a different body. The Stripe charge may be the
    // legitimate purchase's charge (same params return the same charge), so never refund on conflict.
    if (error.message.includes('IDEMPOTENCY_CONFLICT')) {
      log('warn', 'purchase.idempotency_conflict', { idempotencyKey: input.idempotencyKey });
      throw mapMoneyError(error);
    }
    log('error', 'purchase.debit_failed_refunding', {
      stripeRef: charge.stripeRef,
      message: error.message,
    });
    try {
      await refundCharge(stripe, charge.stripeRef, input.idempotencyKey);
    } catch (refundErr) {
      // The charge is still captured. Keep the key usable so a retry settles it, and report the
      // original failure rather than the refund error.
      log('error', 'purchase.refund_failed', {
        stripeRef: charge.stripeRef,
        message: refundErr instanceof Error ? refundErr.message : String(refundErr),
      });
      throw mapMoneyError(error);
    }
    // Refunded: tombstone the key so no retry can replay the refunded PaymentIntent.
    const { error: tombErr } = await db.from('idempotency_keys').insert({
      key: input.idempotencyKey,
      agent_id: input.agentId,
      response: { failed: true },
      request_hash: input.requestHash ?? null,
    });
    if (tombErr !== null && tombErr.code !== '23505') {
      log('error', 'purchase.tombstone_failed', { message: tombErr.message });
    }
    throw mapMoneyError(error);
  }
  log('info', 'purchase.executed', { path: charge.path, decision: input.decision });
  return { ledgerId: data as string, stripeRef: charge.stripeRef, path: charge.path };
}

export { AgentWalletError };
