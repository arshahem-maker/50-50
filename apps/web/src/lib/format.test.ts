import { describe, expect, it } from 'vitest';

import { eurSigned } from './format';

describe('eurSigned', () => {
  it('formats negative ledger amounts (purchases, transfers out) instead of throwing', () => {
    expect(() => eurSigned(-2599)).not.toThrow();
    expect(eurSigned(-2599)).toBe('−€25.99');
  });
  it('formats positive amounts like eur', () => {
    expect(eurSigned(100000)).toBe('€1,000.00');
  });
});
