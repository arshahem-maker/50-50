import { formatEUR } from '@agent-wallet/core';

/** Money is always shown from integer cents. Italian formatting is used for the Italian-market locale. */
export const eur = (cents: number) => formatEUR(cents, 'en-IE');

/**
 * Ledger amounts are signed: purchases and transfers out are stored as negative cents.
 * formatEUR only accepts non-negative cents, so format the magnitude and add a minus sign.
 */
export const eurSigned = (cents: number) => (cents < 0 ? `\u2212${eur(-cents)}` : eur(cents));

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
  // Reasons from the checkout-guard risk model (see docs/decisions/0007).
  NEW_MERCHANT_FOR_USER: 'New merchant for you',
  UNUSUAL_CATEGORY_FOR_USER: 'Unusual category for you',
  UNUSUAL_TIME_FOR_USER: 'Unusual time for you',
  FRAUD_PATTERN_MATCH: 'Matches known fraud patterns',
};

/** Tone for each reason code. Every code in REASON_LABEL has a tone; a test enforces it. */
export const REASON_TONE: Record<string, 'cyan' | 'violet' | 'mint' | 'amber' | 'coral' | 'muted'> = {
  HIGH_RISK: 'coral',
  FRAUD_PATTERN_MATCH: 'coral',
  PAYMENT_REDIRECT_INTENT: 'coral',
  KILL_SWITCH: 'coral',
  OUTSIDE_MANDATE: 'coral',
  RISK_SERVICE_UNAVAILABLE: 'coral',
  ELEVATED_RISK: 'amber',
  BURST_ACTIVITY: 'amber',
  AMOUNT_ABOVE_AVERAGE: 'amber',
  NEW_COUNTERPARTY: 'amber',
  NEW_MERCHANT_FOR_USER: 'amber',
  UNUSUAL_CATEGORY_FOR_USER: 'amber',
  UNUSUAL_TIME_FOR_USER: 'amber',
  UNVERIFIED_MERCHANT: 'amber',
  ABOVE_SILENT_LIMIT: 'amber',
  DAILY_CAP: 'violet',
};
