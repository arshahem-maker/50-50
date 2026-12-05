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
    await refundCharge(stripe, charge.stripeRef, input.idempotencyKey);
    throw mapMoneyError(error);
  }
  log('info', 'purchase.executed', { path: charge.path, decision: input.decision });
  return { ledgerId: data as string, stripeRef: charge.stripeRef, path: charge.path };
}

export { AgentWalletError };
