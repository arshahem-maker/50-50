import type { RiskCheckSource, RiskServiceState } from '@agent-wallet/core';

import { REASON_LABEL, REASON_TONE } from './format';
import type { Tone } from '@/components/ui';

export const STATE_VIEW: Record<RiskServiceState, { tone: Tone; label: string }> = {
  healthy: { tone: 'mint', label: 'Healthy' },
  degraded: { tone: 'amber', label: 'Degraded' },
  down: { tone: 'coral', label: 'Down' },
  stub: { tone: 'violet', label: 'Built-in rules' },
};

export const SOURCE_VIEW: Record<RiskCheckSource, { tone: Tone; label: string }> = {
  remote: { tone: 'muted', label: 'Remote' },
  stub: { tone: 'violet', label: 'Rules' },
  fail_closed: { tone: 'coral', label: 'Fail-closed' },
};

/** Readable label for a reason code. Unknown codes are humanised, never hidden. */
export function reasonLabel(code: string): string {
  const known = REASON_LABEL[code];
  if (known !== undefined) return known;
  return code
    .toLowerCase()
    .split('_')
    .map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');
}

export function reasonTone(code: string): Tone {
  return REASON_TONE[code] ?? 'muted';
}

/** Coarse relative time. Deterministic given `now`, so it is testable. */
export function relativeTime(iso: string | null, now: Date): string {
  if (iso === null) return 'never';
  const seconds = Math.round((now.getTime() - Date.parse(iso)) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

export interface MixSegment {
  key: 'silent' | 'one_tap' | 'blocked' | 'policy';
  label: string;
  count: number;
  tone: Tone;
  pct: number;
}

/** Four-segment decision mix. Percentages sum to 100 when there is any activity, and 0 otherwise. */
export function decisionMix(by: Record<MixSegment['key'], number>): MixSegment[] {
  const total = by.silent + by.one_tap + by.blocked + by.policy;
  const defs: Omit<MixSegment, 'count' | 'pct'>[] = [
    { key: 'silent', label: 'Silent', tone: 'mint' },
    { key: 'one_tap', label: 'Needs your tap', tone: 'amber' },
    { key: 'blocked', label: 'Blocked', tone: 'coral' },
    { key: 'policy', label: 'Policy', tone: 'violet' },
  ];
  return defs.map((d) => ({
    ...d,
    count: by[d.key],
    pct: total === 0 ? 0 : Math.round((by[d.key] / total) * 100),
  }));
}
