import { describe, expect, it } from 'vitest';

import { REASON_LABEL, REASON_TONE } from './format';
import { decisionMix, reasonLabel, relativeTime } from './fraud-risk-view';

describe('REASON_TONE', () => {
  it('covers every reason that has a label', () => {
    const missing = Object.keys(REASON_LABEL).filter((code) => REASON_TONE[code] === undefined);
    expect(missing).toEqual([]);
  });
});

describe('reasonLabel', () => {
  it('uses the label for a known code and humanises an unknown one', () => {
    expect(reasonLabel('HIGH_RISK')).toBe('High risk');
    expect(reasonLabel('SOME_NEW_CODE')).toBe('Some new code');
  });
});

describe('relativeTime', () => {
  const now = new Date('2026-12-05T12:00:00Z');
  it('handles null and the common ranges', () => {
    expect(relativeTime(null, now)).toBe('never');
    expect(relativeTime('2026-12-05T11:59:40Z', now)).toBe('just now');
    expect(relativeTime('2026-12-05T11:30:00Z', now)).toBe('30 min ago');
    expect(relativeTime('2026-12-05T09:00:00Z', now)).toBe('3 h ago');
    expect(relativeTime('2026-11-28T12:00:00Z', now)).toBe('7 days ago');
  });
});

describe('decisionMix', () => {
  it('sums to 100 with activity and to 0 without', () => {
    const mix = decisionMix({ silent: 1, one_tap: 1, blocked: 1, policy: 1 });
    expect(mix.reduce((s, x) => s + x.pct, 0)).toBe(100);
    expect(decisionMix({ silent: 0, one_tap: 0, blocked: 0, policy: 0 }).every((x) => x.pct === 0)).toBe(true);
  });
});
