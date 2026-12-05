import { Card, Meter, Pill, Stat } from '@/components/ui';
import { DemoButton } from '@/components/demo-button';
import { DECISION_TONE, REASON_LABEL, eur, eurSigned } from '@/lib/format';
import { createServerSupabase } from '@/lib/supabase-server';
import { signOut } from '@/app/demo-actions';
import { VIEW_COOKIE, parseView } from '@/components/shell/nav';
import Link from 'next/link';
import { cookies } from 'next/headers';

import { ClaudeShopper } from './claude-shopper';
import { FraudSimulator } from './fraud-simulator';

/** Claude's tool loop runs inside a server action on this page; give it time to finish. */
export const maxDuration = 60;

/** Overview: live balance, today's spend, the Ask Claude panel and recent activity. */
export default async function OverviewPage() {
  const supabase = await createServerSupabase();
  const { data: auth } = await supabase.auth.getUser();

  if (auth.user === null) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-medium">Overview</h1>
        <Card className="flex flex-col items-start gap-4">
          <p>
            You are not signed in. Open the shared demo account to see a live wallet with €1,000 of
            Stripe test money, a connected bank and a shopping agent.
          </p>
          <DemoButton />
        </Card>
      </div>
    );
  }

  const view = parseView((await cookies()).get(VIEW_COOKIE)?.value);
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const [
    { data: profile },
    { data: wallet },
    { data: limits },
    { data: today },
    { data: recent },
    { count: waiting },
  ] = await Promise.all([
    supabase.from('profiles').select('display_name, handle').maybeSingle(),
    supabase.from('wallets').select('balance_cents, pending_cents').maybeSingle(),
    supabase
      .from('spend_limits')
      .select('daily_cap_cents, silent_cap_cents, paused, risk_one_tap, risk_block')
      .maybeSingle(),
    supabase
      .from('ledger_entries')
      .select('amount_cents, kind, status')
      .in('kind', ['purchase', 'transfer_out'])
      .in('status', ['settled', 'pending'])
      .gte('created_at', startOfDay.toISOString()),
    supabase
      .from('ledger_entries')
      .select(
        'id, kind, amount_cents, counterparty_label, request_text, decision, reason_codes, created_at',
      )
      .order('created_at', { ascending: false })
      .limit(6),
    supabase
      .from('approvals')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending')
      .gt('expires_at', new Date().toISOString()),
  ]);

  const spent = (today ?? []).reduce((n, r) => n + Math.abs(Number(r.amount_cents)), 0);
  const cap = Number(limits?.daily_cap_cents ?? 25000);
  const silent = Number(limits?.silent_cap_cents ?? 5000);
  const oneTap = Math.round(Number(limits?.risk_one_tap ?? 0.35) * 100);
  const block = Math.round(Number(limits?.risk_block ?? 0.8) * 100);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-medium">
            Overview{' '}
            <span className="text-base font-normal text-muted">
              · {view === 'human' ? 'Human view' : 'Agent view'}
            </span>
          </h1>
          <p className="text-sm text-muted">
            Signed in as {profile?.display_name ?? profile?.handle ?? auth.user.email}
          </p>
        </div>
        <form action={signOut}>
          <button
            type="submit"
            className="min-h-11 rounded-control border border-line px-4 text-sm hover:bg-panel2"
          >
            Sign out
          </button>
        </form>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card glow className="md:col-span-2">
          <p className="text-sm text-muted">Available balance</p>
          <p className="mt-2 font-mono text-4xl">{eur(Number(wallet?.balance_cents ?? 0))}</p>
          {Number(wallet?.pending_cents ?? 0) > 0 && (
            <p className="mt-1 text-sm text-muted">
              {eur(Number(wallet?.pending_cents))} top-up on its way
            </p>
          )}
        </Card>
        <Stat label="Spent today" value={eur(spent)} hint={`Daily cap ${eur(cap)}`} />
        <Card className="md:col-span-3">
          <Meter label="Daily cap used" value={spent} max={cap} />
          <p className="mt-3 flex flex-wrap gap-2 text-sm text-muted">
            {limits?.paused ? (
              <Pill tone="coral">spending paused</Pill>
            ) : (
              <Pill tone="mint">agents active</Pill>
            )}
            <Pill tone="violet">silent up to {eur(silent)}</Pill>
            <Pill tone="amber">one tap from {oneTap}% risk</Pill>
            <Pill tone="coral">blocked from {block}% risk</Pill>
          </p>
        </Card>
      </div>

      {view === 'agent' ? (
        <ClaudeShopper />
      ) : (
        <Card className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-medium">Needs your decision</h2>
            <p className="mt-1 text-sm text-muted">
              {(waiting ?? 0) === 0
                ? 'Nothing is waiting for you. Your agents are inside your rules.'
                : `${waiting} purchase${waiting === 1 ? '' : 's'} waiting for your one-tap approval.`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/approvals"
              className="inline-flex min-h-11 items-center rounded-control bg-cyan px-4 font-medium text-bg"
            >
              Open approvals
            </Link>
            <Link
              href="/risk"
              className="inline-flex min-h-11 items-center rounded-control border border-line px-4 hover:bg-panel2"
            >
              Adjust risk & autonomy
            </Link>
          </div>
        </Card>
      )}

      <FraudSimulator />

      <Card>
        <h2 className="text-lg font-medium">Recent activity</h2>
        {(recent ?? []).length === 0 ? (
          <p className="mt-2 text-sm text-muted">Nothing yet. Ask Claude to buy something.</p>
        ) : (
          <ul className="mt-3 flex flex-col divide-y divide-line">
            {(recent ?? []).map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
              >
                <span className="min-w-0">
                  <span>{r.request_text || r.counterparty_label || r.kind}</span>
                  {(r.reason_codes ?? []).slice(0, 2).map((code: string) => (
                    <span key={code} className="ml-2 text-xs text-muted">
                      {REASON_LABEL[code] ?? code}
                    </span>
                  ))}
                </span>
                <span className="flex items-center gap-2">
                  <Pill tone={DECISION_TONE[r.decision as keyof typeof DECISION_TONE] ?? 'muted'}>
                    {r.decision}
                  </Pill>
                  <span className="font-mono">{eurSigned(Number(r.amount_cents))}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
