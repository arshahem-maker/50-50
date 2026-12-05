import { describe, expect, it } from 'vitest';

import { decideTier, type TierInput } from './tiers.ts';

const base: TierInput = {
  amount: 1000,
  riskScore: 0,
  kind: 'purchase',
  counterpartyTrust: null,
  counterpartySilentLimit: null,
  merchantVerified: true,
  withinMandate: true,
  dailySpent: 0,
  dailyCap: 25000,
  silentCap: 5000,
  paused: false,
};

describe('decideTier: blocking rules, in order', () => {
  it.each<[string, Partial<TierInput>, string[]]>([
    [
      'kill switch wins over everything',
      { paused: true, dailySpent: 99999, riskScore: 0.99 },
      ['KILL_SWITCH'],
    ],
    ['daily cap is exactly at the limit: allowed', { dailySpent: 24000, amount: 1000 }, []],
    ['daily cap exceeded by one cent', { dailySpent: 24000, amount: 1001 }, ['DAILY_CAP']],
    ['purchase outside mandate', { withinMandate: false }, ['OUTSIDE_MANDATE']],
    ['outside mandate is ignored for transfers', { kind: 'transfer', withinMandate: false }, []],
    ['risk 0.80 is blocked', { riskScore: 0.8 }, ['HIGH_RISK']],
  ])('%s', (_name, override, reasons) => {
    const result = decideTier({ ...base, ...override });
    if (reasons.length === 0) {
      expect(result.tier).not.toBe('blocked');
    } else {
      expect(result).toEqual({ tier: 'blocked', reasons: [reasons[0]] });
    }
  });

  it('risk 0.79 is one-tap, not blocked', () => {
    expect(decideTier({ ...base, riskScore: 0.79 })).toEqual({
      tier: 'one_tap',
      reasons: ['ELEVATED_RISK'],
    });
  });

  it('kill switch reason is returned alone even when the cap is also exceeded', () => {
    expect(decideTier({ ...base, paused: true, dailySpent: 25000 })).toEqual({
      tier: 'blocked',
      reasons: ['KILL_SWITCH'],
    });
  });

  it('daily cap is checked before mandate scope', () => {
    expect(decideTier({ ...base, dailySpent: 25000, withinMandate: false })).toEqual({
      tier: 'blocked',
      reasons: ['DAILY_CAP'],
    });
  });

  it('mandate is checked before risk', () => {
    expect(decideTier({ ...base, withinMandate: false, riskScore: 0.95 })).toEqual({
      tier: 'blocked',
      reasons: ['OUTSIDE_MANDATE'],
    });
  });
});

describe('decideTier: one-tap rules are collected', () => {
  it.each<[string, Partial<TierInput>, string[]]>([
    ['elevated risk at 0.35', { riskScore: 0.35 }, ['ELEVATED_RISK']],
    ['risk just below 0.35 is silent', { riskScore: 0.349 }, []],
    ['new counterparty', { kind: 'transfer', counterpartyTrust: 'new' }, ['NEW_COUNTERPARTY']],
    ['known counterparty is silent', { kind: 'transfer', counterpartyTrust: 'known' }, []],
    ['trusted counterparty is silent', { kind: 'transfer', counterpartyTrust: 'trusted' }, []],
    ['unverified merchant on purchase', { merchantVerified: false }, ['UNVERIFIED_MERCHANT']],
    ['unknown merchant verification on purchase is silent', { merchantVerified: undefined }, []],
    ['above silent cap', { amount: 5001 }, ['ABOVE_SILENT_LIMIT']],
    ['exactly at silent cap is silent', { amount: 5000 }, []],
    [
      'above counterparty silent limit (lower than cap)',
      { kind: 'transfer', amount: 2000, counterpartySilentLimit: 1500 },
      ['ABOVE_SILENT_LIMIT'],
    ],
    [
      'within counterparty silent limit',
      { kind: 'transfer', amount: 1500, counterpartySilentLimit: 1500 },
      [],
    ],
    [
      'null counterparty limit is ignored',
      { kind: 'transfer', amount: 1500, counterpartySilentLimit: null },
      [],
    ],
  ])('%s', (_name, override, reasons) => {
    const result = decideTier({ ...base, ...override });
    if (reasons.length === 0) {
      expect(result).toEqual({ tier: 'silent', reasons: [] });
    } else {
      expect(result.tier).toBe('one_tap');
      expect(result.reasons).toEqual(reasons);
    }
  });

  it('combines several one-tap reasons in rule order', () => {
    const result = decideTier({
      ...base,
      kind: 'transfer',
      riskScore: 0.5,
      counterpartyTrust: 'new',
      amount: 9000,
    });
    expect(result).toEqual({
      tier: 'one_tap',
      reasons: ['ELEVATED_RISK', 'NEW_COUNTERPARTY', 'ABOVE_SILENT_LIMIT'],
    });
  });

  it('a clean purchase inside every limit is silent', () => {
    expect(decideTier(base)).toEqual({ tier: 'silent', reasons: [] });
  });
});

describe('decideTier: per-user risk thresholds', () => {
  const strict = { riskOneTap: 0.2, riskBlock: 0.5 };
  it.each<[string, Partial<TierInput>, string, string[]]>([
    ['default thresholds still apply without user settings', { riskScore: 0.3 }, 'silent', []],
    [
      'stricter one-tap threshold',
      { riskScore: 0.3, thresholds: strict },
      'one_tap',
      ['ELEVATED_RISK'],
    ],
    ['stricter block threshold', { riskScore: 0.5, thresholds: strict }, 'blocked', ['HIGH_RISK']],
    [
      'looser thresholds let a 0.5 score through',
      { riskScore: 0.5, thresholds: { riskOneTap: 0.6, riskBlock: 0.9 } },
      'silent',
      [],
    ],
    [
      'blocking rules before risk still win',
      { riskScore: 0.1, thresholds: strict, paused: true },
      'blocked',
      ['KILL_SWITCH'],
    ],
  ])('%s', (_name, patch, tier, reasons) => {
    const decision = decideTier({ ...base, ...patch });
    expect(decision.tier).toBe(tier);
    expect(decision.reasons).toEqual(reasons);
  });
});
