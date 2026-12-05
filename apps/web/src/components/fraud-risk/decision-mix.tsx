import { Card } from '@/components/ui';
import { decisionMix, type MixSegment } from '@/lib/fraud-risk-view';

const BAR: Record<MixSegment['tone'], string> = {
  mint: 'bg-mint',
  amber: 'bg-amber',
  coral: 'bg-coral',
  violet: 'bg-violet',
  cyan: 'bg-cyan',
  muted: 'bg-dim',
};
const TEXT: Record<MixSegment['tone'], string> = {
  mint: 'text-mint',
  amber: 'text-amber',
  coral: 'text-coral',
  violet: 'text-violet',
  cyan: 'text-cyan',
  muted: 'text-muted',
};

/** Stacked bar of decisions. The bar is one labelled image; the legend and a table carry the same numbers as text. */
export function DecisionMix({
  by,
}: {
  by: Record<'silent' | 'one_tap' | 'blocked' | 'policy', number>;
}) {
  const segments = decisionMix(by);
  const total = segments.reduce((s, x) => s + x.count, 0);
  const description = segments.map((s) => `${s.label} ${s.count}`).join(', ');
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">Decision mix</h2>
      {total === 0 ? (
        <p className="text-sm text-muted">No checks in this window yet.</p>
      ) : (
        <>
          <div
            role="img"
            aria-label={`Decision mix, ${total} checks: ${description}`}
            className="flex h-3 w-full overflow-hidden rounded-pill bg-panel2"
          >
            {segments
              .filter((s) => s.count > 0)
              .map((s) => (
                <div key={s.key} className={BAR[s.tone]} style={{ width: `${s.pct}%` }} />
              ))}
          </div>
          <ul className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            {segments.map((s) => (
              <li key={s.key} className="flex items-center gap-2">
                <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-pill ${BAR[s.tone]}`} />
                <span className={TEXT[s.tone]}>{s.label}</span>
                <span className="font-mono text-text">{s.count}</span>
              </li>
            ))}
          </ul>
          <table className="sr-only">
            <caption>Decision mix counts</caption>
            <thead>
              <tr>
                <th scope="col">Decision</th>
                <th scope="col">Checks</th>
              </tr>
            </thead>
            <tbody>
              {segments.map((s) => (
                <tr key={s.key}>
                  <td>{s.label}</td>
                  <td>{s.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Card>
  );
}
