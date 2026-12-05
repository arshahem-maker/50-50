import { describe, expect, it } from 'vitest';

import { AgentWalletError, moneyErrorFromMessage, REASON_CODES } from './errors.ts';

describe('AgentWalletError', () => {
  it('maps codes to HTTP statuses', () => {
    expect(new AgentWalletError('UNAUTHORIZED', 'x').status).toBe(401);
    expect(new AgentWalletError('IDEMPOTENCY_CONFLICT', 'x').status).toBe(409);
    expect(new AgentWalletError('DAILY_CAP', 'x').status).toBe(403);
    expect(new AgentWalletError('INSUFFICIENT_FUNDS', 'x').status).toBe(402);
  });

  it('falls back to 500 for codes without an explicit status', () => {
    expect(new AgentWalletError('LEDGER_APPEND_ONLY', 'x').status).toBe(500);
    expect(new AgentWalletError('HIGH_RISK', 'x').status).toBe(500);
  });

  it('serialises to the { error: { code, message } } shape', () => {
    const err = new AgentWalletError('VALIDATION_FAILED', 'bad input');
    expect(JSON.parse(JSON.stringify(err))).toEqual({
      error: { code: 'VALIDATION_FAILED', message: 'bad input' },
    });
  });

  it('includes details when given', () => {
    const err = new AgentWalletError('VALIDATION_FAILED', 'bad', { field: 'amountCents' });
    expect(err.toJSON()).toEqual({
      error: { code: 'VALIDATION_FAILED', message: 'bad', details: { field: 'amountCents' } },
    });
    expect(err.name).toBe('AgentWalletError');
  });
});

describe('moneyErrorFromMessage', () => {
  it('extracts a known code from a Postgres message', () => {
    expect(moneyErrorFromMessage('DAILY_CAP')).toBe('DAILY_CAP');
    expect(moneyErrorFromMessage('INSUFFICIENT_FUNDS: balance too low')).toBe('INSUFFICIENT_FUNDS');
  });

  it('returns undefined for unknown messages', () => {
    expect(moneyErrorFromMessage('something else')).toBeUndefined();
    expect(moneyErrorFromMessage('')).toBeUndefined();
  });

  it('reason codes are unique', () => {
    expect(new Set(REASON_CODES).size).toBe(REASON_CODES.length);
  });
});
