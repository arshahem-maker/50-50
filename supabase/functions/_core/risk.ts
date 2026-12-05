import { z } from 'zod';

import { detectPaymentRedirect } from './injection.ts';

/**
 * Risk contract (MASTER §3.5). The model advises; the platform enforces.
 * Documented for implementers in docs/risk-contract.md (Phase 4).
 */
export const RISK_MODEL_VERSION_STUB = 'rules-stub-1';

const uuid = z.uuid();

export const RiskRequestSchema = z.object({
  userId: uuid,
  agentId: uuid,
  action: z.enum(['purchase', 'transfer', 'topup']),
  amountCents: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  currency: z.literal('EUR'),
  merchantId: uuid.optional(),
  counterpartyUserId: uuid.optional(),
  intentText: z.string().max(1000),
  recent: z.object({
    count24h: z.number().int().nonnegative(),
    sum24hCents: z.number().int().nonnegative(),
    avgTicketCents: z.number().int().nonnegative(),
    /** Actions in the last 10 minutes. Used by the burst rule. */
    count10min: z.number().int().nonnegative().optional(),
  }),
  /** Extra signals the stub needs. Optional so a remote model is not forced to use them. */
  context: z
    .object({
      counterpartyNew: z.boolean().optional(),
      merchantVerified: z.boolean().optional(),
    })
    .optional(),
});

export const RiskResponseSchema = z.object({
  score: z.number().min(0).max(1),
  reasons: z.array(z.string().max(64)).max(20),
  creditLimitCents: z.number().int().nonnegative().optional(),
  modelVersion: z.string().min(1).max(64),
});

export type RiskRequest = z.infer<typeof RiskRequestSchema>;
export type RiskResponse = z.infer<typeof RiskResponseSchema>;

export interface RiskStubResult extends RiskResponse {
  reasons: string[];
}

/**
 * Deterministic rules stub. Used when no remote model is configured, and on remote failure.
 * Pure function: same input, same output.
 */
export function rulesStubScore(request: RiskRequest): RiskStubResult {
  let score = 0;
  const reasons: string[] = [];

  const { amountCents, recent } = request;
  if (recent.avgTicketCents > 0) {
    if (amountCents > recent.avgTicketCents * 3) {
      score += 0.25;
      reasons.push('AMOUNT_ABOVE_AVERAGE');
    } else if (amountCents > recent.avgTicketCents * 1.5) {
      score += 0.1;
      reasons.push('AMOUNT_ABOVE_AVERAGE');
    }
  }

  if (request.context?.counterpartyNew === true) {
    score += 0.2;
    reasons.push('NEW_COUNTERPARTY');
  }

  if (request.action === 'purchase' && request.context?.merchantVerified === false) {
    score += 0.15;
    reasons.push('UNVERIFIED_MERCHANT');
  }

  if ((recent.count10min ?? 0) > 5) {
    score += 0.3;
    reasons.push('BURST_ACTIVITY');
  }

  if (detectPaymentRedirect(request.intentText).length > 0) {
    // Payment-redirect language alone is enough to block (see MASTER §3.4, rule 4).
    score += 0.85;
    reasons.push('PAYMENT_REDIRECT_INTENT');
  }

  return {
    score: Math.min(1, Math.round(score * 1000) / 1000),
    reasons,
    modelVersion: RISK_MODEL_VERSION_STUB,
  };
}
