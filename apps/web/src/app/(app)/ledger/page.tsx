import { createServerSupabase } from '@/lib/supabase-server';
import { Card, Pill } from '@/components/ui';
import { DECISION_TONE, REASON_LABEL, eurSigned } from '@/lib/format';

const KINDS = ['all', 'purchase', 'transfer_out', 'transfer_in', 'topup'] as const;
type Searchable = { kind?: string; decision?: string; cursor?: string };

/** Ledger: time, request, counterparty, risk, decision, amount. Cursor-paged, horizontally scrollable on small screens. */
export default async function LedgerPage({ searchParams }: { searchParams: Promise<Searchable> }) {
  const sp = await searchParams;
  const supabase = await createServerSupabase();
  let query = supabase
    .from('ledger_entries')
    .select(
      'id, kind, amount_cents, counterparty_label, request_text, risk_score, decision, status, reason_codes, created_at',
    )
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(26);
  if (sp.kind && sp.kind !== 'all' && (KINDS as readonly string[]).includes(sp.kind))
    query = query.eq('kind', sp.kind);
  if (sp.decision) query = query.eq('decision', sp.decision);
  if (sp.cursor) query = query.lt('created_at', sp.cursor);
  const { data, error } = await query;

  if (error !== null) {
    return <Card>Could not load the ledger. Try again.</Card>;
  }
  const rows = data ?? [];
  const page = rows.slice(0, 25);
  const next = rows.length > 25 ? page[page.length - 1]?.created_at : undefined;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-medium">Ledger</h1>
      <form className="flex flex-wrap gap-2" aria-label="Filter ledger">
        <label className="flex flex-col text-sm text-muted">
          Kind
          <select
            name="kind"
            defaultValue={sp.kind ?? 'all'}
            className="min-h-11 rounded-control border border-line bg-panel2 px-3 text-text"
          >
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="min-h-11 self-end rounded-control border border-line px-4">
          Apply
        </button>
      </form>
      {page.length === 0 ? (
        <Card>No activity yet. Money movements and blocked attempts appear here.</Card>
      ) : (
        <div className="overflow-x-auto rounded-card border border-line">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th className="p-3">Time</th>
                <th className="p-3">Request</th>
                <th className="p-3">Counterparty</th>
                <th className="p-3">Risk</th>
                <th className="p-3">Decision</th>
                <th className="p-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {page.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <td className="p-3 font-mono text-muted">
                    {new Date(r.created_at).toLocaleString('en-IE')}
                  </td>
                  <td className="p-3">{r.request_text || r.kind}</td>
                  <td className="p-3">{r.counterparty_label}</td>
                  <td className="p-3 font-mono">
                    {r.risk_score === null ? '—' : Number(r.risk_score).toFixed(2)}
                  </td>
                  <td className="p-3">
                    <Pill tone={DECISION_TONE[r.decision as keyof typeof DECISION_TONE] ?? 'muted'}>
                      {r.decision}
                    </Pill>
                    {(r.reason_codes ?? []).slice(0, 2).map((code: string) => (
                      <span key={code} className="ml-1 text-xs text-muted">
                        {REASON_LABEL[code] ?? code}
                      </span>
                    ))}
                  </td>
                  <td
                    className={`p-3 text-right font-mono ${r.amount_cents < 0 ? 'text-text' : 'text-mint'}`}
                  >
                    {eurSigned(Number(r.amount_cents))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {next !== undefined && (
        <a
          href={`/ledger?cursor=${encodeURIComponent(next)}`}
          className="self-start rounded-control border border-line px-4 py-3"
        >
          Older
        </a>
      )}
    </div>
  );
}
