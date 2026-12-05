import { describe, expect, it } from 'vitest';

import { AUTONOMY_PRESETS, matchPreset, riskBands } from './risk-policy';

describe('riskBands', () => {
  it('splits the scale at the default thresholds', () => {
    expect(riskBands(0.35, 0.8).map((b) => b.width)).toEqual([35, 45, 20]);
  });

  it('always adds up to 100 and never goes negative', () => {
    for (const [a, b] of [
      [0, 1],
      [0.5, 0.5],
      [0.9, 0.2],
      [1.4, -1],
    ]) {
      const widths = riskBands(a ?? 0, b ?? 0).map((x) => x.width);
      expect(widths.reduce((s, w) => s + w, 0)).toBe(100);
      expect(widths.every((w) => w >= 0)).toBe(true);
    }
  });
});

describe('autonomy presets', () => {
  it('match the limits they set', () => {
    expect(matchPreset(0, 25000)).toBe('ask');
    expect(matchPreset(5000, 25000)).toBe('everyday');
    expect(matchPreset(25000, 25000)).toBe('autopilot');
    expect(matchPreset(1234, 25000)).toBeNull();
  });

  it('are ordered from least to most autonomy', () => {
    expect(AUTONOMY_PRESETS.map((p) => p.id)).toEqual(['ask', 'small', 'everyday', 'autopilot']);
  });
});
