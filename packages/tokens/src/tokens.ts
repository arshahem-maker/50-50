/**
 * Design tokens from design/v1/index.html. This file is the single source of truth.
 * tokens.css is generated from it and checked by a test (see css.test.ts).
 */
export const colors = {
  bg: '#05070E',
  panel: '#0A0F1D',
  panel2: '#0E1426',
  line: '#18203A',
  text: '#E8EEF8',
  muted: '#8C98AE',
  dim: '#5D6982',
  cyan: '#3EE6FF',
  violet: '#8B7BFF',
  mint: '#5EF2C0',
  amber: '#FFC46B',
  coral: '#FF8A5B',
} as const;

export const radius = {
  card: '18px',
  control: '12px',
  pill: '999px',
} as const;

export const font = {
  sans: '"Space Grotesk"',
  mono: '"JetBrains Mono"',
} as const;

export const layout = {
  /** Minimum touch target in CSS pixels. */
  touchTarget: '44px',
} as const;

/**
 * Semantic roles, per the design brief:
 * cyan = primary action/links, violet = policy/system, mint = success/silent,
 * amber = needs approval/pending, coral = blocked/danger.
 */
export const semantic = {
  primary: colors.cyan,
  policy: colors.violet,
  success: colors.mint,
  pending: colors.amber,
  danger: colors.coral,
} as const;

export type ColorToken = keyof typeof colors;
