import { colors, font, layout, radius } from './tokens';

/** Renders the token set as a :root CSS block. Output is committed as tokens.css. */
export function toCss(): string {
  const lines: string[] = [];
  lines.push(
    '/* Generated from src/tokens.ts. Do not edit by hand; run `pnpm --filter @agent-wallet/tokens gen:css`. */',
  );
  lines.push(':root {');
  for (const [name, value] of Object.entries(colors)) {
    lines.push(`  --color-${kebab(name)}: ${value};`);
  }
  for (const [name, value] of Object.entries(radius)) {
    lines.push(`  --radius-${kebab(name)}: ${value};`);
  }
  for (const [name, value] of Object.entries(font)) {
    lines.push(`  --font-${kebab(name)}: ${value};`);
  }
  for (const [name, value] of Object.entries(layout)) {
    lines.push(`  --layout-${kebab(name)}: ${value};`);
  }
  lines.push('}');
  return lines.join('\n') + '\n';
}

function kebab(s: string): string {
  return s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}
