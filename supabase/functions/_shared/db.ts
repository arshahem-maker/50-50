import { AgentWalletError, moneyErrorFromMessage } from '@agent-wallet/core';

/** Unwraps a supabase-js result, turning database errors into INTERNAL and rethrowing the original message. */
export function must<T>(
  result: { data: T | null; error: { message: string } | null },
  what: string,
): T {
  if (result.error !== null) {
    throw new Error(`${what}: ${result.error.message}`);
  }
  if (result.data === null) {
    throw new AgentWalletError('NOT_FOUND', `${what} not found`);
  }
  return result.data;
}

/** Maps a money-function RPC error (raised as P0001 with the code as message) to a typed API error. */
export function mapMoneyError(error: { message: string }): AgentWalletError {
  const code = moneyErrorFromMessage(error.message);
  if (code !== undefined) {
    return new AgentWalletError(code, humanMessage(code), { raw: error.message });
  }
  return new AgentWalletError('INTERNAL', 'Money operation failed');
}

function humanMessage(code: string): string {
  const messages: Record<string, string> = {
    KILL_SWITCH: 'Spending is paused by the account owner',
    DAILY_CAP: 'This would exceed the daily spending cap',
    INSUFFICIENT_FUNDS: 'Not enough balance',
    OUTSIDE_MANDATE: 'This action is outside the mandate',
    MANDATE_EXPIRED: 'The mandate has expired',
    MANDATE_NOT_ACTIVE: 'The mandate has already been used or revoked',
    PRICE_MISMATCH: 'The amount does not match the offer price',
    SELF_TRANSFER: 'You cannot send money to yourself',
    INVALID_AMOUNT: 'Invalid amount',
    OFFER_NOT_FOUND: 'Offer not found or inactive',
    MANDATE_NOT_FOUND: 'Mandate not found',
    IDEMPOTENCY_CONFLICT: 'Idempotency-Key was already used with a different request',
  };
  return messages[code] ?? 'Request rejected';
}
