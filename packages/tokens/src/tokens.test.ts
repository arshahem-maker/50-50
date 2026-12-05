import { describe, expect, it } from 'vitest';

import { AA_TEXT, contrastRatio, isHexColor } from './contrast';
import { colors, layout, radius } from './tokens';

describe('design tokens', () => {
  it('every colour is a valid #RRGGBB hex value', () => {
    for (const [name, value] of Object.entries(colors)) {
      expect(isHexColor(value), `${name} = ${value}`).toBe(true);
    }
  });

  it('keeps the exact design values for the main surfaces', () => {
    expect(colors.bg).toBe('#05070E');
    expect(colors.text).toBe('#E8EEF8');
    expect(colors.cyan).toBe('#3EE6FF');
  });

  it('uses the spec radii and 44px minimum touch target', () => {
    expect(radius).toEqual({ card: '18px', control: '12px', pill: '999px' });
    expect(layout.touchTarget).toBe('44px');
  });

  describe('WCAG AA (4.5:1) on body text', () => {
    const surfaces = [colors.bg, colors.panel, colors.panel2] as const;
    const textOnSurface = [colors.text, colors.muted] as const;
    for (const text of textOnSurface) {
      for (const surface of surfaces) {
        it(`${text} on ${surface}`, () => {
          expect(contrastRatio(text, surface)).toBeGreaterThanOrEqual(AA_TEXT);
        });
      }
    }

    const accentOnBg = [
      colors.cyan,
      colors.mint,
      colors.amber,
      colors.coral,
      colors.violet,
    ] as const;
    for (const accent of accentOnBg) {
      it(`accent ${accent} on bg`, () => {
        expect(contrastRatio(accent, colors.bg)).toBeGreaterThanOrEqual(AA_TEXT);
      });
    }
  });

  it('dim is only for non-essential text and is documented as such', () => {
    // dim is intentionally below AA. The design brief restricts it to non-essential text at >= 14px.
    expect(contrastRatio(colors.dim, colors.bg)).toBeLessThan(AA_TEXT);
  });
});
