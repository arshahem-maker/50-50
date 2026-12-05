import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { toCss } from './css';

describe('tokens.css', () => {
  it('matches the output generated from tokens.ts (run gen:css after changing tokens)', () => {
    const committed = readFileSync(fileURLToPath(new URL('./tokens.css', import.meta.url)), 'utf8');
    expect(committed).toBe(toCss());
  });

  it('declares the colour variables used by the web app', () => {
    expect(toCss()).toContain('--color-bg: #05070E;');
    expect(toCss()).toContain('--color-cyan: #3EE6FF;');
    expect(toCss()).toContain('--radius-card: 18px;');
  });
});
