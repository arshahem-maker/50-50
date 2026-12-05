import { describe, expect, it } from 'vitest';

import { EuroInputSchemaValue } from './euro';

describe('euro input', () => {
  it('converts user entry to integer cents', () => {
    expect(EuroInputSchemaValue('25,50')).toBe(2550);
    expect(EuroInputSchemaValue('€100')).toBe(10000);
  });
  it('rejects non-amounts', () => {
    expect(() => EuroInputSchemaValue('twelve')).toThrow();
  });
});
