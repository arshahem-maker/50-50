import { createServerSupabase } from '@/lib/supabase-server';
import { Card } from '@/components/ui';
import { DEFAULT_POLICY } from '@/lib/risk-policy';

import { RiskPolicyForm } from './risk-policy-form';

/**
 * Risk & autonomy: how much agents may do on their own, and at which risk score the platform asks
 * or blocks. Saved through the Human API; decideTier reads the same values (ADR 0010).
 */
export default async function RiskPage() {
  const supabase = await createServerSupabase();
  const { data } = await supabase
    .from('spend_limits')
    .select('daily_cap_cents, silent_cap_cents, risk_one_tap, risk_block')
    .maybeSingle();

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-medium">Risk &amp; autonomy</h1>
      <p className="text-muted">
        Every agent purchase and transfer gets a risk score from 0 to 100%. Choose how much your
        agents may spend on their own, and at what risk the platform asks you first or blocks the
        payment.
      </p>
      <RiskPolicyForm
        dailyCapCents={Number(data?.daily_cap_cents ?? DEFAULT_POLICY.dailyCapCents)}
        silentCapCents={Number(data?.silent_cap_cents ?? DEFAULT_POLICY.silentCapCents)}
        riskOneTap={Number(data?.risk_one_tap ?? DEFAULT_POLICY.riskOneTap)}
        riskBlock={Number(data?.risk_block ?? DEFAULT_POLICY.riskBlock)}
      />
      <Card>
        <h2 className="text-lg font-medium">How a payment is decided</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted">
          <li>Paused, over the daily cap, or outside the agent&apos;s mandate: blocked.</li>
          <li>Risk at or above your block level: blocked.</li>
          <li>
            Risk at or above your approval level, a new counterparty, an unverified merchant, or
            above your silent limit: you approve with one tap.
          </li>
          <li>Otherwise the agent pays silently.</li>
        </ol>
      </Card>
    </div>
  );
}
