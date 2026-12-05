import { describe, expect, it } from 'vitest';

import { AgentWalletError } from './errors.ts';
import { compileMandate, DEFAULT_TTL_SECONDS, MAX_TTL_SECONDS } from './mandates.ts';

const ctx = { dailyRemainingCents: 25000, silentCapCents: 5000 };

describe('compileMandate', () => {
  it('uses an explicit amount in the text and wins over history', () => {
    const m = compileMandate('groceries under €90', { ...ctx, lastSimilarCents: 1000 });
    expect(m.maxCents).toBe(9000);
    expect(m.source).toBe('explicit');
    expect(m.category).toBe('groceries');
  });

  it.each([
    ['max 25,50', 2550],
    ['up to €12.5', 1250],
    ['at most 7', 700],
    ['maximum 3,99 coffee', 399],
    ['below €40', 4000],
  ])('parses explicit limit in %j', (text, cents) => {
    expect(compileMandate(text, ctx).maxCents).toBe(cents);
  });

  it('uses last similar purchase plus a 10% buffer', () => {
    const m = compileMandate('coffee beans', { ...ctx, lastSimilarCents: 1450 });
    expect(m.maxCents).toBe(1595);
    expect(m.source).toBe('history');
    expect(m.category).toBe('coffee');
  });

  it('caps history-based limits at four times the silent cap', () => {
    const m = compileMandate('train pass', {
      dailyRemainingCents: 25000,
      silentCapCents: 1000,
      lastSimilarCents: 9000,
    });
    expect(m.maxCents).toBe(4000);
  });

  it('applies the 10% buffer before the caps', () => {
    expect(compileMandate('train pass', { ...ctx, lastSimilarCents: 9000 }).maxCents).toBe(9900);
  });

  it('caps history-based limits at the remaining daily allowance', () => {
    const m = compileMandate('train pass', {
      dailyRemainingCents: 3000,
      silentCapCents: 5000,
      lastSimilarCents: 2800,
    });
    expect(m.maxCents).toBe(3000);
  });

  it('ignores a zero last-similar amount and falls back to the default', () => {
    const m = compileMandate('something', { ...ctx, lastSimilarCents: 0 });
    expect(m.source).toBe('default');
  });

  it('falls back to the silent cap when there is no history and no amount', () => {
    const m = compileMandate('phone case', ctx);
    expect(m.maxCents).toBe(5000);
    expect(m.source).toBe('default');
    expect(m.category).toBe('electronics');
  });

  it('default fallback is also capped by the remaining daily allowance', () => {
    const m = compileMandate('anything', { dailyRemainingCents: 1200, silentCapCents: 5000 });
    expect(m.maxCents).toBe(1200);
  });

  it('returns null category when no keyword matches', () => {
    expect(compileMandate('something unusual', ctx).category).toBeNull();
  });

  it('defaults the TTL to 900 seconds and accepts the bounds', () => {
    expect(compileMandate('x', ctx).ttlSeconds).toBe(DEFAULT_TTL_SECONDS);
    expect(compileMandate('x', ctx, 1).ttlSeconds).toBe(1);
    expect(compileMandate('x', ctx, MAX_TTL_SECONDS).ttlSeconds).toBe(MAX_TTL_SECONDS);
  });

  it.each([0, 3601, 1.5, -10])('rejects TTL %s', (ttl) => {
    expect(() => compileMandate('x', ctx, ttl)).toThrow(AgentWalletError);
  });

  it('scopes to the chosen merchant when one is given, otherwise null', () => {
    expect(compileMandate('x', { ...ctx, merchantId: 'm-1' }).merchantId).toBe('m-1');
    expect(compileMandate('x', ctx).merchantId).toBeNull();
  });

  it('is deterministic for identical input', () => {
    const a = compileMandate('milk and eggs under 20', ctx);
    const b = compileMandate('milk and eggs under 20', ctx);
    expect(a).toEqual(b);
  });

  it('rejects a compiled limit that is not positive', () => {
    expect(() => compileMandate('x', { dailyRemainingCents: 0, silentCapCents: 5000 })).toThrow(
      AgentWalletError,
    );
  });
});
