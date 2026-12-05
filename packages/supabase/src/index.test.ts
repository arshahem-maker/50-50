import { describe, expect, it } from 'vitest';

import { SUPABASE_PACKAGE } from './index';

describe('supabase package', () => {
  it('exports its package identifier', () => {
    expect(SUPABASE_PACKAGE).toBe('@agent-wallet/supabase');
  });
});
