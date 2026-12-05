import { describe, expect, it } from 'vitest';

import { AgentWalletError } from './errors.ts';
import { assertCents, formatEUR, toCents } from './money.ts';

describe('toCents', () => {
  it.each<[string, number]>([
    ['25', 2500],
    ['25.5', 2550],
    ['25,50', 2550],
    ['25.50', 2550],
    ['€25.50', 2550],
    ['€ 25,50', 2550],
    ['1.234,56', 123456],
    ['1,234.56', 123456],
    ['0', 0],
    ['0,01', 1],
    ['  12 ', 1200],
  ])('parses %s', (input, cents) => {
    expect(toCents(input)).toBe(cents);
  });

  it('accepts a finite number and rounds to cents', () => {
    expect(toCents(12.345)).toBe(1235);
    expect(toCents(0)).toBe(0);
  });

  it.each(['', '-5', '€', 'abc', '1.234', '12.345', '1,2,3', '1..2'])('rejects %j', (input) => {
    expect(() => toCents(input)).toThrow(AgentWalletError);
  });

  it('rejects negative, NaN and infinite numbers', () => {
    expect(() => toCents(-1)).toThrow(AgentWalletError);
    expect(() => toCents(Number.NaN)).toThrow(AgentWalletError);
    expect(() => toCents(Number.POSITIVE_INFINITY)).toThrow(AgentWalletError);
  });

  it('rejects amounts that overflow a safe integer', () => {
    expect(() => toCents('999999999999999999999')).toThrow(AgentWalletError);
    expect(() => toCents(Number.MAX_SAFE_INTEGER)).toThrow(AgentWalletError);
  });
});

describe('assertCents', () => {
  it('accepts non-negative safe integers', () => {
    expect(() => {
      assertCents(0);
    }).not.toThrow();
    expect(() => {
      assertCents(42);
    }).not.toThrow();
  });

  it.each([-1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 2, '5'])('rejects %s', (value) => {
    expect(() => {
      assertCents(value);
    }).toThrow(AgentWalletError);
  });
});

describe('formatEUR', () => {
  it('formats for en-IE with the euro symbol', () => {
    expect(formatEUR(2550, 'en-IE')).toContain('€25.50');
  });

  it('formats for it-IT with a decimal comma', () => {
    const formatted = formatEUR(123456789, 'it-IT');
    expect(formatted).toContain('1.234.567,89');
    expect(formatted).toContain('€');
  });

  it('it-IT leaves four-digit amounts ungrouped, per Italian style', () => {
    expect(formatEUR(123456, 'it-IT')).toContain('1234,56');
  });

  it('defaults to en-IE', () => {
    expect(formatEUR(100)).toBe(formatEUR(100, 'en-IE'));
  });

  it('rejects non-integer cents', () => {
    expect(() => formatEUR(1.5)).toThrow(AgentWalletError);
  });
});
