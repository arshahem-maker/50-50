-- Row Level Security and explicit Data API grants (required for projects created after 30 May 2026).
-- Default deny: RLS on every table, no policy = no access. Clients get read-only access to their own
-- rows; money tables are never writable by clients.

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles','funding_sources','wallets','topup_policies','spend_limits','agents','agent_keys',
    'counterparties','merchants','offers','mandates','approvals','ledger_entries','idempotency_keys'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- profiles: read own; update display name only
alter table public.profiles enable row level security;
create policy profiles_select_own on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

-- read-only own rows
create policy funding_sources_select_own on public.funding_sources for select to authenticated using (user_id = (select auth.uid()));
grant select on public.funding_sources to authenticated;

create policy wallets_select_own on public.wallets for select to authenticated using (user_id = (select auth.uid()));
grant select on public.wallets to authenticated;

-- topup policy: owner may change the plan, not the internals
create policy topup_policies_select_own on public.topup_policies for select to authenticated using (user_id = (select auth.uid()));
create policy topup_policies_update_own on public.topup_policies for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select on public.topup_policies to authenticated;
grant update (mode, threshold_cents, amount_cents, max_per_day, unsettled_cap_cents, weekday) on public.topup_policies to authenticated;

-- spend limits: owner may change caps; paused is only set through kill_switch
create policy spend_limits_select_own on public.spend_limits for select to authenticated using (user_id = (select auth.uid()));
create policy spend_limits_update_own on public.spend_limits for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select on public.spend_limits to authenticated;
grant update (daily_cap_cents, silent_cap_cents) on public.spend_limits to authenticated;

create policy agents_select_own on public.agents for select to authenticated using (owner_id = (select auth.uid()));
grant select on public.agents to authenticated;

-- agent keys: only metadata, never the hash
create policy agent_keys_select_own on public.agent_keys for select to authenticated using (
  agent_id in (select id from public.agents where owner_id = (select auth.uid()))
);
grant select (id, agent_id, prefix, revoked_at, created_at) on public.agent_keys to authenticated;

create policy counterparties_select_own on public.counterparties for select to authenticated using (owner_id = (select auth.uid()));
grant select on public.counterparties to authenticated;

-- merchants and offers are public catalogue data for signed-in users
create policy merchants_select_authenticated on public.merchants for select to authenticated using (true);
create policy offers_select_authenticated on public.offers for select to authenticated using (true);
grant select on public.merchants to authenticated;
grant select on public.offers to authenticated;

create policy mandates_select_own on public.mandates for select to authenticated using (user_id = (select auth.uid()));
grant select on public.mandates to authenticated;

create policy approvals_select_own on public.approvals for select to authenticated using (user_id = (select auth.uid()));
grant select on public.approvals to authenticated;

create policy ledger_entries_select_own on public.ledger_entries for select to authenticated using (user_id = (select auth.uid()));
grant select on public.ledger_entries to authenticated;

-- idempotency_keys: no policy and no grant. Service role only.

-- Realtime: the web and mobile apps subscribe to these.
alter publication supabase_realtime add table public.ledger_entries;
alter publication supabase_realtime add table public.approvals;
