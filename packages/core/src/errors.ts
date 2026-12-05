/** Typed error codes shared by the API, the apps and the MCP server. */

/** Codes raised by the money functions in Postgres (P0001) and mapped to API responses. */
export const MONEY_ERROR_CODES = [
  'INVALID_AMOUNT',
  'SELF_TRANSFER',
  'KILL_SWITCH',
  'DAILY_CAP',
  'INSUFFICIENT_FUNDS',
  'MANDATE_NOT_FOUND',
  'MANDATE_NOT_ACTIVE',
  'MANDATE_EXPIRED',
  'OUTSIDE_MANDATE',
  'OFFER_NOT_FOUND',
  'PRICE_MISMATCH',
  'IDEMPOTENCY_CONFLICT',
  'LEDGER_APPEND_ONLY',
] as const;

/** Reason codes explaining a tier decision. Shown to humans and agents. */
export const REASON_CODES = [
  'KILL_SWITCH',
  'DAILY_CAP',
  'OUTSIDE_MANDATE',
  'HIGH_RISK',
  'ELEVATED_RISK',
  'NEW_COUNTERPARTY',
  'UNVERIFIED_MERCHANT',
  'ABOVE_SILENT_LIMIT',
  'RISK_SERVICE_UNAVAILABLE',
  'AMOUNT_ABOVE_AVERAGE',
  'BURST_ACTIVITY',
  'PAYMENT_REDIRECT_INTENT',
] as const;

/** Codes for request-level API errors. */
export const API_ERROR_CODES = [
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'VALIDATION_FAILED',
  'IDEMPOTENCY_KEY_REQUIRED',
  'IDEMPOTENCY_CONFLICT',
  'RATE_LIMITED',
  'NOT_IMPLEMENTED',
  'INTERNAL',
] as const;

export type MoneyErrorCode = (typeof MONEY_ERROR_CODES)[number];
export type ReasonCode = (typeof REASON_CODES)[number];
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];
export type ErrorCode = MoneyErrorCode | ReasonCode | ApiErrorCode;

const HTTP_STATUS: Partial<Record<ErrorCode, number>> = {
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION_FAILED: 400,
  IDEMPOTENCY_KEY_REQUIRED: 400,
  IDEMPOTENCY_CONFLICT: 409,
  RATE_LIMITED: 429,
  NOT_IMPLEMENTED: 501,
  INTERNAL: 500,
  INVALID_AMOUNT: 400,
  SELF_TRANSFER: 400,
  KILL_SWITCH: 403,
  DAILY_CAP: 403,
  INSUFFICIENT_FUNDS: 402,
  MANDATE_NOT_FOUND: 404,
  MANDATE_NOT_ACTIVE: 409,
  MANDATE_EXPIRED: 409,
  OUTSIDE_MANDATE: 403,
  OFFER_NOT_FOUND: 404,
  PRICE_MISMATCH: 409,
  LEDGER_APPEND_ONLY: 500,
};

/** Error carrying a stable code and an HTTP status. Safe to serialise to `{ error: { code, message, details } }`. */
export class AgentWalletError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: Record<string, unknown>;

  constructor(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'AgentWalletError';
    this.code = code;
    this.status = HTTP_STATUS[code] ?? 500;
    if (details !== undefined) {
      this.details = details;
    }
  }

  toJSON(): { error: { code: ErrorCode; message: string; details?: Record<string, unknown> } } {
    return {
      error:
        this.details === undefined
          ? { code: this.code, message: this.message }
          : { code: this.code, message: this.message, details: this.details },
    };
  }
}

/** Maps a raw Postgres exception message (e.g. "DAILY_CAP") to a known money error code, or undefined. */
export function moneyErrorFromMessage(message: string): MoneyErrorCode | undefined {
  const head = message.split(':')[0]?.trim() ?? '';
  return (MONEY_ERROR_CODES as readonly string[]).includes(head)
    ? (head as MoneyErrorCode)
    : undefined;
}
