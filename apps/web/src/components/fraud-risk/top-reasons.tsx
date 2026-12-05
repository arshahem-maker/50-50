import { Card, Meter, Pill } from '@/components/ui';
import { reasonLabel, reasonTone } from '@/lib/fraud-risk-view';

/** Most frequent reason codes with their share of checks. Share uses the same total as the summary. */
export function TopReasons({
  reasons,
  totalChecks,
}: {
  reasons: { code: string; count: number }[];
  totalChecks: number;
}) {
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">Top reasons</h2>
      {reasons.length === 0 ? (
        <p className="text-sm text-muted">No reasons recorded in this window.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {reasons.map((r) => (
            <li key={r.code} className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-3">
                <Pill tone={reasonTone(r.code)}>{reasonLabel(r.code)}</Pill>
                <span className="font-mono text-sm">{r.count}</span>
              </div>
              <Meter label={`${reasonLabel(r.code)} share of checks`} value={r.count} max={totalChecks} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
