import type { ReasonCode } from './errors.ts';

/** Tunable thresholds. Change them here only; SQL checks mirror these values. */
export const THRESHOLDS = {
  riskBlock: 0.8,
  riskOneTap: 0.35,
} as const;

export interface RiskThresholds {
  /** Risk score at or above which an action needs a one-tap approval. */
  riskOneTap: number;
  /** Risk score at or above which an action is blocked. */
  riskBlock: number;
}

export type Tier = 'silent' | 'one_tap' | 'blocked';

export type CounterpartyTrust = 'trusted' | 'known' | 'new';

export interface TierInput {
  /** Amount of this action, integer cents. */
  amount: number;
  riskScore: number;
  /** Purchase or transfer. Mandate and merchant rules apply to purchases only. */
  kind: 'purchase' | 'transfer';
  counterpartyTrust?: CounterpartyTrust | null;
  /** Counterparty's own silent limit (transfers), integer cents. */
  counterpartySilentLimit?: number | null;
  merchantVerified?: boolean;
  withinMandate?: boolean;
  dailySpent: number;
  dailyCap: number;
  silentCap: number;
  paused: boolean;
  /** The user's own thresholds (spend_limits). Defaults to THRESHOLDS. */
  thresholds?: RiskThresholds;
}

export interface TierDecision {
  tier: Tier;
  reasons: ReasonCode[];
}

/**
 * Decides how an action is handled. Rules are evaluated in the order given by the design brief.
 * Blocking rules return immediately, with that one reason. One-tap rules are collected, so a
 * caller sees every reason that applies (for example new counterparty and above silent limit).
 */
export function decideTier(input: TierInput): TierDecision {
  const t = input.thresholds ?? THRESHOLDS;
  // 1. Kill switch
  if (input.paused) {
    return blocked('KILL_SWITCH');
  }
  // 2. Daily cap
  if (input.dailySpent + input.amount > input.dailyCap) {
    return blocked('DAILY_CAP');
  }
  // 3. Purchase outside mandate
  if (input.kind === 'purchase' && input.withinMandate === false) {
    return blocked('OUTSIDE_MANDATE');
  }
  // 4. High risk
  if (input.riskScore >= t.riskBlock) {
    return blocked('HIGH_RISK');
  }

  const oneTap = new Set<ReasonCode>();
  // 5. Elevated risk
  if (input.riskScore >= t.riskOneTap) {
    oneTap.add('ELEVATED_RISK');
  }
  // 6. New counterparty or unverified merchant
  if (input.counterpartyTrust === 'new') {
    oneTap.add('NEW_COUNTERPARTY');
  }
  if (input.kind === 'purchase' && input.merchantVerified === false) {
    oneTap.add('UNVERIFIED_MERCHANT');
  }
  // 7. Above the silent cap, or above the counterparty's own silent limit
  const counterpartyLimit = input.counterpartySilentLimit;
  if (
    input.amount > input.silentCap ||
    (counterpartyLimit != null && input.amount > counterpartyLimit)
  ) {
    oneTap.add('ABOVE_SILENT_LIMIT');
  }

  if (oneTap.size > 0) {
    return { tier: 'one_tap', reasons: [...oneTap] };
  }
  // 8. Otherwise
  return { tier: 'silent', reasons: [] };
}

function blocked(reason: ReasonCode): TierDecision {
  return { tier: 'blocked', reasons: [reason] };
}
