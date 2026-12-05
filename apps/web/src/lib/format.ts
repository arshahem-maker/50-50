import { formatEUR } from '@agent-wallet/core';

/** Money is always shown from integer cents. Italian formatting is used for the Italian-market locale. */
export const eur = (cents: number) => formatEUR(cents, 'en-IE');

export const DECISION_TONE = {
  silent: 'mint',
  one_tap: 'amber',
  blocked: 'coral',
  policy: 'violet',
} as const;

export const REASON_LABEL: Record<string, string> = {
  KILL_SWITCH: 'Spending paused',
  DAILY_CAP: 'Daily cap reached',
  OUTSIDE_MANDATE: 'Outside mandate',
  HIGH_RISK: 'High risk',
  ELEVATED_RISK: 'Elevated risk',
  NEW_COUNTERPARTY: 'New counterparty',
  UNVERIFIED_MERCHANT: 'Unverified merchant',
  ABOVE_SILENT_LIMIT: 'Above silent limit',
  PAYMENT_REDIRECT_INTENT: 'Payment-redirect language',
  AMOUNT_ABOVE_AVERAGE: 'Above average ticket',
  BURST_ACTIVITY: 'Burst of activity',
  RISK_SERVICE_UNAVAILABLE: 'Risk service unavailable',
};
