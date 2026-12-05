/** Top-up rules (MASTER §3.8). Pure functions, so the caps are unit-tested without Stripe. */

export interface TopupPolicy {
  mode: 'auto' | 'weekly' | 'manual';
  thresholdCents: number;
  amountCents: number;
  maxPerDay: number;
  unsettledCapCents: number;
  weekday: number | null;
}

export interface TopupState {
  balanceCents: number;
  pendingCents: number;
  topupsToday: number;
  topupsThisWeek: number;
  /** 0 = Sunday … 6 = Saturday, in Europe/Rome. */
  weekdayRome: number;
}

export type TopupDecision =
  { ok: true } | { ok: false; reason: 'CAP_UNSETTLED' | 'CAP_PER_DAY' | 'NOT_DUE' };

/** Checks the unsettled cap and the per-day count. SEPA settles in days, so pending money counts. */
export function topupAllowed(
  policy: Pick<TopupPolicy, 'amountCents' | 'unsettledCapCents' | 'maxPerDay'>,
  state: Pick<TopupState, 'pendingCents' | 'topupsToday'>,
): TopupDecision {
  if (state.topupsToday >= policy.maxPerDay) {
    return { ok: false, reason: 'CAP_PER_DAY' };
  }
  if (state.pendingCents + policy.amountCents > policy.unsettledCapCents) {
    return { ok: false, reason: 'CAP_UNSETTLED' };
  }
  return { ok: true };
}

/** Whether an automatic run should top up now. Auto: balance below threshold. Weekly: on the chosen day, once a week. */
export function autoTopupDue(policy: TopupPolicy, state: TopupState): boolean {
  if (policy.mode === 'manual') {
    return false;
  }
  if (policy.mode === 'auto') {
    return state.balanceCents < policy.thresholdCents;
  }
  return policy.weekday === state.weekdayRome && state.topupsThisWeek === 0;
}
