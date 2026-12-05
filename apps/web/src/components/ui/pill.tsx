export type Tone = 'cyan' | 'violet' | 'mint' | 'amber' | 'coral' | 'muted';

/** Semantic tone mapping from the design brief: cyan action, violet policy, mint success, amber pending, coral blocked. */
const tones: Record<Tone, string> = {
  cyan: 'text-cyan border-cyan/40',
  violet: 'text-violet border-violet/40',
  mint: 'text-mint border-mint/40',
  amber: 'text-amber border-amber/40',
  coral: 'text-coral border-coral/40',
  muted: 'text-muted border-line',
};

export function Pill({ tone = 'muted', children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <span
      className={`inline-flex items-center rounded-pill border px-2.5 py-0.5 font-mono text-xs ${tones[tone]}`}
    >
      {children}
    </span>
  );
}
