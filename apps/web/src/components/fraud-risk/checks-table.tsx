import { Card, Pill } from '@/components/ui';
import type { RiskCheckRow } from '@agent-wallet/core';

import { DECISION_TONE, eur } from '@/lib/format';
import { reasonLabel, reasonTone, SOURCE_VIEW } from '@/lib/fraud-risk-view';

const MAX_REASON_PILLS = 3;

/** Recent evaluations. Probes are excluded upstream. Score is shown as a number, never by colour alone. */
export function ChecksTable({ rows }: { rows: RiskCheckRow[] }) {
  return (
    <div className="overflow-x-auto rounded-card border border-line bg-panel">
      <table className="min-w-full text-left text-sm">
        <caption className="sr-only">Recent risk checks</caption>
        <thead className="text-muted">
          <tr>
            <th scope="col" className="px-4 py-3 font-normal">Time</th>
            <th scope="col" className="px-4 py-3 font-normal">Action</th>
            <th scope="col" className="px-4 py-3 font-normal">Amount</th>
            <th scope="col" className="px-4 py-3 font-normal">Score</th>
            <th scope="col" className="px-4 py-3 font-normal">Decision</th>
            <th scope="col" className="px-4 py-3 font-normal">Reasons</th>
            <th scope="col" className="px-4 py-3 font-normal">Source</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const shown = r.reasonCodes.slice(0, MAX_REASON_PILLS);
            const more = r.reasonCodes.length - shown.length;
            const source = SOURCE_VIEW[r.source];
            return (
              <tr key={r.id} className="border-t border-line">
                <td className="px-4 py-3 font-mono whitespace-nowrap">
                  <time dateTime={r.createdAt}>{new Date(r.createdAt).toLocaleString('en-IE')}</time>
                </td>
                <td className="px-4 py-3 capitalize">{r.action}</td>
                <td className="px-4 py-3 font-mono">{eur(r.amountCents)}</td>
                <td className="px-4 py-3 font-mono">{r.score.toFixed(3)}</td>
                <td className="px-4 py-3">
                  <Pill tone={DECISION_TONE[r.decision]}>{r.decision.replace('_', ' ')}</Pill>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1">
                    {shown.map((code) => (
                      <Pill key={code} tone={reasonTone(code)}>
                        {reasonLabel(code)}
                      </Pill>
                    ))}
                    {more > 0 && <span className="text-muted">+{more}</span>}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <Pill tone={source.tone}>{source.label}</Pill>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && (
        <Card className="m-4 text-sm text-muted">No checks match these filters.</Card>
      )}
    </div>
  );
}
