import { AgentWalletError } from '@agent-wallet/core';

import { requireEnv } from '../_shared/env.ts';
import { errorResponse, json, preflight } from '../_shared/http.ts';
import { log } from '../_shared/logger.ts';
import { runTopup, startOfRomeDay } from '../_shared/funding.ts';
import { autoTopupDue, type TopupPolicy } from '../_shared/topup.ts';
import { stripeClient } from '../_shared/stripe.ts';
import { adminClient } from '../_shared/supabase.ts';

/**
 * Scheduled top-ups. Called every 15 minutes by pg_cron through pg_net, with a shared secret header.
 * Handles policies in 'auto' and 'weekly' mode. Manual policies are never touched.
 */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();
  try {
    if (req.headers.get('x-topup-secret') !== requireEnv('TOPUP_RUNNER_SECRET')) {
      throw new AgentWalletError('UNAUTHORIZED', 'Bad runner secret');
    }
    const admin = adminClient();
    const stripe = stripeClient();
    const { data: policies, error } = await admin
      .from('topup_policies')
      .select('*')
      .in('mode', ['auto', 'weekly']);
    if (error !== null) throw new Error(`policies: ${error.message}`);

    const now = new Date();
    const dayKey = startOfRomeDay(now).toISOString().slice(0, 10);
    const weekdayRome = Number(
      new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Rome', weekday: 'short' }).format(
        now,
      ) === 'Sun'
        ? 0
        : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(
            new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Rome', weekday: 'short' }).format(
              now,
            ),
          ) + 1,
    );

    const results: Record<string, string> = {};
    for (const row of policies ?? []) {
      const policy: TopupPolicy = {
        mode: row.mode,
        thresholdCents: Number(row.threshold_cents),
        amountCents: Number(row.amount_cents),
        maxPerDay: Number(row.max_per_day),
        unsettledCapCents: Number(row.unsettled_cap_cents),
        weekday: row.weekday,
      };
      const { data: wallet } = await admin
        .from('wallets')
        .select('balance_cents')
        .eq('user_id', row.user_id)
        .single();
      const { count: thisWeek } = await admin
        .from('ledger_entries')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', row.user_id)
        .eq('kind', 'topup')
        .neq('status', 'failed')
        .gte('created_at', new Date(now.getTime() - 6 * 24 * 3600_000).toISOString());

      const due = autoTopupDue(policy, {
        balanceCents: Number(wallet?.balance_cents ?? 0),
        pendingCents: 0,
        topupsToday: 0,
        topupsThisWeek: thisWeek ?? 0,
        weekdayRome,
      });
      if (!due) {
        results[row.user_id] = 'not_due';
        continue;
      }
      try {
        const r = await runTopup(admin, stripe, {
          userId: row.user_id,
          amountCents: policy.amountCents,
          source: policy.mode,
          dayKey,
        });
        results[row.user_id] = `created:${r.status}`;
      } catch (err) {
        log('warn', 'topup.skipped', {
          userId: row.user_id,
          message: err instanceof Error ? err.message : String(err),
        });
        results[row.user_id] = 'skipped';
      }
    }
    return json({ processed: Object.keys(results).length, results });
  } catch (err) {
    return errorResponse(err);
  }
});
