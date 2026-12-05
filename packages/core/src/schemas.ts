import { z } from 'zod';

import { toCents } from './money.ts';

/** Zod schemas for every Agent API and Human API request and response (MASTER §3.6, §3.7). */

const uuid = z.uuid();

/** Idempotency-Key: a UUID, or 16–64 URL-safe characters. */
export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;
export const IdempotencyKeySchema = z
  .string()
  .refine((v) => z.uuid().safeParse(v).success || IDEMPOTENCY_KEY_PATTERN.test(v), {
    error: 'Idempotency-Key must be a UUID or 16–64 URL-safe characters',
  });

/** Handle: lowercase letters, digits, dot, underscore, hyphen; 3–30 chars. */
export const HANDLE_PATTERN = /^[a-z0-9._-]{3,30}$/;
export const HandleSchema = z
  .string()
  .regex(HANDLE_PATTERN, 'handle must be 3–30 chars of a-z, 0-9, . _ -');

/** Integer cents, safe, non-negative. */
export const CentsSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const PositiveCentsSchema = CentsSchema.refine(
  (v) => v > 0,
  'amount must be greater than zero',
);

// ---- Agent API (MASTER §3.6) ----

export const BalanceResponseSchema = z.object({
  balanceCents: CentsSchema,
  pendingCents: CentsSchema,
  dailySpentCents: CentsSchema,
  dailyCapCents: CentsSchema,
  paused: z.boolean(),
});

export const OffersQuerySchema = z.object({
  intent: z.string().trim().min(1).max(500),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const CreateMandateRequestSchema = z.object({
  intentText: z.string().trim().min(1).max(500),
  maxCents: PositiveCentsSchema,
  merchantId: uuid.optional(),
  category: z.string().trim().min(1).max(40).optional(),
  ttlSeconds: z.number().int().min(1).max(3600).default(900),
});

export const PurchaseRequestSchema = z.object({
  mandateId: uuid,
  offerId: uuid,
});

export const TransferRequestSchema = z.object({
  toHandle: HandleSchema,
  amountCents: PositiveCentsSchema,
  memo: z.string().max(140).default(''),
});

export const ApprovalParamsSchema = z.object({ id: uuid });

/** Web marketplace: ask the demo agent to buy one offer. Price and merchant are read server-side. */
export const MarketplaceBuyRequestSchema = z.object({ offerId: uuid });

/** Fraud simulator scenarios shown on the web Overview (ADR 0012). */
export const FraudScenarioSchema = z.enum(['hijacked_agent', 'scam_offer', 'gift_card_drain']);

/** "Ask Claude to shop": the human's request and the per-purchase budget that becomes the mandate. */
export const ClaudeShopRequestSchema = z.object({
  prompt: z.string().trim().min(3).max(500),
  budgetCents: z.number().int().min(100).max(50000),
});

export const LedgerQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().max(200).optional(),
});

// ---- Human API (MASTER §3.7) ----

/** A risk threshold, two decimals, as stored in spend_limits. */
export const RiskThresholdSchema = z
  .number()
  .min(0.05)
  .max(1)
  .transform((n) => Math.round(n * 100) / 100);

export const PolicyUpdateSchema = z
  .object({
    topupMode: z.enum(['auto', 'weekly', 'manual']).optional(),
    thresholdCents: CentsSchema.optional(),
    topupAmountCents: PositiveCentsSchema.optional(),
    maxPerDay: z.number().int().min(0).max(10).optional(),
    unsettledCapCents: CentsSchema.optional(),
    weekday: z.number().int().min(0).max(6).nullable().optional(),
    dailyCapCents: CentsSchema.optional(),
    silentCapCents: CentsSchema.optional(),
    /** Risk score (0.05 to 1) at which actions need a one-tap approval. */
    riskOneTap: RiskThresholdSchema.optional(),
    /** Risk score (0.05 to 1) at which actions are blocked. Must be at least riskOneTap. */
    riskBlock: RiskThresholdSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'at least one field is required')
  .refine(
    (v) => v.riskOneTap === undefined || v.riskBlock === undefined || v.riskOneTap <= v.riskBlock,
    'riskOneTap must not be above riskBlock',
  );

export const CreateAgentRequestSchema = z.object({
  name: z.string().trim().min(1).max(80),
});

export const DecideApprovalRequestSchema = z.object({
  decision: z.enum(['approve', 'decline']),
});

export const ManualTopupRequestSchema = z.object({
  amountCents: PositiveCentsSchema,
});

/** Parses a user-entered amount string (for example "25,50" or "€25.50") into cents, as a Zod transform. */
export const EuroInputSchema = z.string().transform((value, ctx) => {
  try {
    return toCents(value);
  } catch {
    ctx.addIssue({ code: 'custom', message: `cannot parse amount: "${value}"` });
    return z.NEVER;
  }
});

export const ErrorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});
