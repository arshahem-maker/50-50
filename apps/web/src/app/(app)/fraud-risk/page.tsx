import Link from 'next/link';
import {
  deriveServiceStatus,
  RISK_CHECK_DECISIONS,
  RISK_CHECK_SOURCES,
  summarizeChecks,
  type RiskCheckDecision,
  type RiskCheckLike,
  type RiskCheckRow,
  type RiskCheckSource,
} from '@agent-wallet/core';

import { ChecksTable } from '@/components/fraud-risk/checks-table';
import { DecisionMix } from '@/components/fraud-risk/decision-mix';
import { HowItWorks } from '@/components/fraud-risk/how-it-works';
import { ProbeButton } from '@/components/fraud-risk/probe-button';
import { StatusCard } from '@/components/fraud-risk/status-card';
import { TopReasons } from '@/components/fraud-risk/top-reasons';
import { Button, Card, Stat } from '@/components/ui';
import { createServerSupabase } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

type Search = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const SELECT =
  'id, action, amount_cents, score, reason_codes, model_version, source, latency_ms, decision, is_probe, created_at';

interface DbRow {
  id: string;
  action: RiskCheckRow['action'];
  amount_cents: number;
  score: number;
  reason_codes: string[] | null;
  model_version: string;
  source: RiskCheckSource;
  latency_ms: number | null;
  decision: RiskCheckDecision;
  is_probe: boolean;
  created_at: string;
}

const toLike = (r: DbRow): RiskCheckLike => ({
  source: r.source,
  decision: r.decision,
  score: Number(r.score),
  latencyMs: r.latency_ms,
  reasonCodes: r.reason_codes ?? [],
  modelVersion: r.model_version,
  isProbe: r.is_probe,
  createdAt: r.created_at,
});

const toRow = (r: DbRow): RiskCheckRow => ({
  id: r.id,
  action: r.action,
  amountCents: Number(r.amount_cents),
  score: Number(r.score),
  reasonCodes: r.reason_codes ?? [],
  modelVersion: r.model_version,
  source: r.source,
  latencyMs: r.latency_ms,
  decision: r.decision,
  isProbe: r.is_probe,
  createdAt: r.created_at,
});

/** Builds a same-page link that keeps the current filters and window. */
function hrefWith(params: Record<string, string | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') q.set(k, v);
  const s = q.toString();
  return s === '' ? '/fraud-risk' : `/fraud-risk?${s}`;
}

/** Fraud & Risk. Reads the signed-in user's rows through RLS and computes everything with the core functions. */
export default async function FraudRiskPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const days = first(sp.days) === '30' ? 30 : 7;
  const decision = RISK_CHECK_DECISIONS.find((d) => d === first(sp.decision));
  const source = RISK_CHECK_SOURCES.find((s) => s === first(sp.source));
  const cursor = first(sp.cursor);
  const now = new Date();

  const supabase = await createServerSupabase();
  const { data: auth } = await supabase.auth.getUser();
  if (auth.user === null) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-medium">Fraud &amp; Risk</h1>
        <Card>
          <p>Sign in to see your risk activity.</p>
        </Card>
      </div>
    );
  }

  const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
  const [windowRes, statusRes, listRes] = await Promise.all([
    supabase.from('risk_checks').select(SELECT).gte('created_at', since).order('created_at', { ascending: false }).limit(5000),
    supabase.from('risk_checks').select(SELECT).order('created_at', { ascending: false }).limit(200),
    (() => {
      let q = supabase.from('risk_checks').select(SELECT).eq('is_probe', false).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(26);
      if (decision !== undefined) q = q.eq('decision', decision);
      if (source !== undefined) q = q.eq('source', source);
      if (cursor !== undefined) {
        const [createdAt, id] = cursor.split('|');
        if (createdAt !== undefined && id !== undefined) {
          q = q.or(`created_at.lt.${createdAt},and(created_at.eq.${createdAt},id.lt.${id})`);
        }
      }
      return q;
    })(),
  ]);
  if (windowRes.error !== null || statusRes.error !== null || listRes.error !== null) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-medium">Fraud &amp; Risk</h1>
        <Card>
          <p className="text-coral">Risk activity could not be loaded. Try again in a moment.</p>
        </Card>
      </div>
    );
  }

  const windowRows = (windowRes.data ?? []) as DbRow[];
  const statusRows = (statusRes.data ?? []) as DbRow[];
  const listRows = (listRes.data ?? []) as DbRow[];

  // The browser cannot see whether a remote URL is configured. Infer the mode from recent evidence.
  const remoteRecent = statusRows.some(
    (r) => r.source === 'remote' && now.getTime() - Date.parse(r.created_at) <= 24 * 60 * 60 * 1000,
  );
  const status = deriveServiceStatus(statusRows.map(toLike), now, remoteRecent ? 'remote' : 'stub');
  const summary = summarizeChecks(windowRows.map(toLike), days);

  const hasPageMore = listRows.length > 25;
  const pageRows = listRows.slice(0, 25).map(toRow);
  const last = pageRows[pageRows.length - 1];
  const nextCursor = hasPageMore && last !== undefined ? `${last.createdAt}|${last.id}` : undefined;
  const filters = { days: String(days), decision, source };

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-medium">Fraud &amp; Risk</h1>
        <p className="text-muted">Every purchase and transfer is scored before it moves. The model advises; your limits decide.</p>
      </header>

      <StatusCard status={status} now={now} />
      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Test the connection</h2>
        <ProbeButton />
      </Card>

      <form method="get" action="/fraud-risk" role="group" aria-label="Time window" className="flex flex-wrap gap-2">
        {[7, 30].map((d) => (
          <Button
            key={d}
            type="submit"
            name="days"
            value={String(d)}
            variant={days === d ? 'primary' : 'ghost'}
            aria-pressed={days === d}
          >
            Last {d} days
          </Button>
        ))}
      </form>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Checks" value={String(summary.totalChecks)} hint={`Last ${days} days`} />
        <Stat label="Held for your tap" value={String(summary.byDecision.one_tap)} hint="Needs approval" />
        <Stat label="Blocked" value={String(summary.byDecision.blocked)} hint="Above the block threshold" />
        <Stat label="Average score" value={summary.avgScore === null ? '—' : summary.avgScore.toFixed(3)} hint="0 to 1" />
      </div>

      {summary.totalChecks === 0 && (
        <Card>
          <p className="text-muted">No risk checks yet. They appear here after the first purchase or transfer.</p>
        </Card>
      )}

      <DecisionMix by={summary.byDecision} />
      <TopReasons reasons={summary.topReasons} totalChecks={summary.totalChecks} />

      <section aria-labelledby="recent-heading" className="flex flex-col gap-3">
        <h2 id="recent-heading" className="text-lg font-medium">Recent checks</h2>
        <form method="get" action="/fraud-risk" className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="days" value={String(days)} />
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">Decision</span>
            <select name="decision" defaultValue={decision ?? ''} className="min-h-11 rounded-control border border-line bg-panel2 px-3 text-text">
              <option value="">All decisions</option>
              {RISK_CHECK_DECISIONS.map((d) => (
                <option key={d} value={d}>{d.replace('_', ' ')}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">Source</span>
            <select name="source" defaultValue={source ?? ''} className="min-h-11 rounded-control border border-line bg-panel2 px-3 text-text">
              <option value="">All sources</option>
              {RISK_CHECK_SOURCES.map((s) => (
                <option key={s} value={s}>{s.replace('_', '-')}</option>
              ))}
            </select>
          </label>
          <Button type="submit" variant="ghost">Apply filters</Button>
        </form>

        <ChecksTable rows={pageRows} />

        <nav aria-label="Pagination" className="flex gap-3">
          {nextCursor !== undefined && (
            <Link className="min-h-11 rounded-control px-3 py-2 text-cyan underline" href={hrefWith({ ...filters, cursor: nextCursor })}>
              Older checks
            </Link>
          )}
        </nav>
      </section>

      <HowItWorks />
    </div>
  );
}
