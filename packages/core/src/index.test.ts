import { describe, expect, it } from 'vitest';

import { CURRENCY } from './index';

describe('core', () => {
  it('is EUR-only, as required for v1', () => {
    expect(CURRENCY).toBe('EUR');
  });
});
