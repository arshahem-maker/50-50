import { createServerSupabase } from '@/lib/supabase-server';
import { Card } from '@/components/ui';
import { LimitsForm } from './limits-form';
import { KillSwitch } from './kill-switch';

/** Spend limits, top-up policy, funding source and the kill switch. Paused is only ever set through the kill switch. */
export default async function SettingsPage() {
  const supabase = await createServerSupabase();
  const [{ data: limits }, { data: policy }, { data: funding }] = await Promise.all([
    supabase.from('spend_limits').select('daily_cap_cents, silent_cap_cents, paused').single(),
    supabase.from('topup_policies').select('mode, threshold_cents, amount_cents').single(),
    supabase
      .from('funding_sources')
      .select('mandate_status, iban_last4')
      .eq('mandate_status', 'active')
      .maybeSingle(),
  ]);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-medium">Settings</h1>
      <Card>
        <h2 className="text-lg font-medium">Spend limits</h2>
        <LimitsForm
          dailyCapCents={limits?.daily_cap_cents ?? 25000}
          silentCapCents={limits?.silent_cap_cents ?? 5000}
        />
      </Card>
      <Card>
        <h2 className="text-lg font-medium">Top-up plan</h2>
        <p className="mt-2 text-sm text-muted">
          {policy?.mode ?? 'auto'} · threshold €
          {((policy?.threshold_cents ?? 10000) / 100).toFixed(2)} · amount €
          {((policy?.amount_cents ?? 20000) / 100).toFixed(2)}
        </p>
      </Card>
      <Card>
        <h2 className="text-lg font-medium">Funding source</h2>
        <p className="mt-2 text-sm text-muted">
          {funding
            ? `SEPA Direct Debit ending ${funding.iban_last4}`
            : 'No bank account connected yet.'}
        </p>
      </Card>
      <KillSwitch paused={limits?.paused ?? false} />
    </div>
  );
}
