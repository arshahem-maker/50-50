/** Risk & autonomy settings: defaults, presets and the bands shown on the page. Pure, so it is unit tested. */

export const DEFAULT_POLICY = {
  dailyCapCents: 25000,
  silentCapCents: 5000,
  riskOneTap: 0.35,
  riskBlock: 0.8,
} as const;

export interface AutonomyPreset {
  id: 'ask' | 'small' | 'everyday' | 'autopilot';
  label: string;
  description: string;
  /** Silent limit in cents; null means "up to the daily cap". */
  silentCapCents: number | null;
}

export const AUTONOMY_PRESETS: readonly AutonomyPreset[] = [
  {
    id: 'ask',
    label: 'Ask me every time',
    description: 'Agents never pay without your one-tap approval.',
    silentCapCents: 0,
  },
  {
    id: 'small',
    label: 'Small purchases',
    description: 'Agents pay up to €20 on their own.',
    silentCapCents: 2000,
  },
  {
    id: 'everyday',
    label: 'Everyday shopping',
    description: 'Agents pay up to €50 on their own.',
    silentCapCents: 5000,
  },
  {
    id: 'autopilot',
    label: 'Full autopilot',
    description: 'Agents pay anything within your daily cap; only risk and limits stop them.',
    silentCapCents: null,
  },
];

/** The preset that matches the current limits, if any. */
export function matchPreset(
  silentCapCents: number,
  dailyCapCents: number,
): AutonomyPreset['id'] | null {
  const hit = AUTONOMY_PRESETS.find((p) =>
    p.silentCapCents === null
      ? silentCapCents >= dailyCapCents
      : p.silentCapCents === silentCapCents,
  );
  return hit?.id ?? null;
}

export interface RiskBand {
  tier: 'silent' | 'one_tap' | 'blocked';
  label: string;
  /** Width in percent of the 0 to 100 risk scale. */
  width: number;
}

/** Splits the 0 to 1 risk scale into the three outcomes for the given thresholds. */
export function riskBands(riskOneTap: number, riskBlock: number): RiskBand[] {
  const oneTap = Math.round(Math.min(Math.max(riskOneTap, 0), 1) * 100);
  const block = Math.max(oneTap, Math.round(Math.min(Math.max(riskBlock, 0), 1) * 100));
  return [
    { tier: 'silent', label: 'Pays silently', width: oneTap },
    { tier: 'one_tap', label: 'Asks you', width: block - oneTap },
    { tier: 'blocked', label: 'Blocked', width: 100 - block },
  ];
}
