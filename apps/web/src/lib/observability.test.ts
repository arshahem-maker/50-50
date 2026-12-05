import { afterEach, describe, expect, it, vi } from 'vitest';

import { setSink, track } from './observability';

afterEach(() => setSink(null));

describe('track', () => {
  it('is a no-op without a sink', () => {
    expect(() => track('kill_switch_used')).not.toThrow();
  });

  it('drops unknown events', () => {
    const capture = vi.fn();
    setSink({ capture });
    track('amount_spent' as never, { amount: '40' });
    expect(capture).not.toHaveBeenCalled();
  });

  it('strips properties that are not allowlisted, so amounts never leave the app', () => {
    const capture = vi.fn();
    setSink({ capture });
    track('purchase_decided', { tier: 'silent', amountCents: '4290', merchant: 'Greenleaf' });
    expect(capture).toHaveBeenCalledWith('purchase_decided', { tier: 'silent' });
  });
});
