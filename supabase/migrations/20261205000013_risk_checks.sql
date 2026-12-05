-- Per-check audit of every risk evaluation: source, latency, model version and the tier decision.
-- Written only by record_risk_check() (service role). Clients may read their own rows.
-- Repo style: user references point at public.profiles (not auth.users), like every other table.

create table public.risk_checks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  agent_id uuid references public.agents (id) on delete set null,
  action text not null check (action in ('purchase', 'transfer', 'topup')),
  amount_cents bigint not null check (amount_cents >= 0),
  currency text not null default 'EUR' check (currency = 'EUR'),
  merchant_id uuid references public.merchants (id) on delete set null,
  counterparty_user_id uuid references public.profiles (id) on delete set null,
  score numeric(4, 3) not null check (score between 0 and 1),
  reason_codes text[] not null default '{}' check (cardinality(reason_codes) <= 20),
  model_version text not null check (length(model_version) between 1 and 64),
  source text not null check (source in ('remote', 'stub', 'fail_closed')),
  latency_ms integer check (latency_ms is null or latency_ms >= 0),
  decision text not null check (decision in ('silent', 'one_tap', 'blocked', 'policy')),
  is_probe boolean not null default false,
  ledger_entry_id uuid references public.ledger_entries (id) on delete set null,
  approval_id uuid references public.approvals (id) on delete set null,
  created_at timestamptz not null default now()
);

create index risk_checks_user_created_idx on public.risk_checks (user_id, created_at desc);
create index risk_checks_user_source_created_idx on public.risk_checks (user_id, source, created_at desc);
create index risk_checks_fail_closed_idx on public.risk_checks (user_id, created_at desc) where source = 'fail_closed';

alter table public.risk_checks enable row level security;
create policy risk_checks_select_own on public.risk_checks
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.risk_checks from anon, authenticated;
grant select on public.risk_checks to authenticated;

-- The only write path. Validates its inputs explicitly so a bad caller gets a named error, not a constraint name.
create or replace function public.record_risk_check(
  p_user uuid,
  p_agent uuid,
  p_action text,
  p_amount bigint,
  p_merchant uuid,
  p_counterparty uuid,
  p_score numeric,
  p_reasons text[],
  p_model_version text,
  p_source text,
  p_latency_ms integer,
  p_decision text,
  p_is_probe boolean,
  p_ledger_entry uuid,
  p_approval uuid
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_score is null or p_score < 0 or p_score > 1 then
    raise exception 'INVALID_RISK_SCORE' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount < 0 then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;
  insert into public.risk_checks (
    user_id, agent_id, action, amount_cents, merchant_id, counterparty_user_id, score,
    reason_codes, model_version, source, latency_ms, decision, is_probe, ledger_entry_id, approval_id
  ) values (
    p_user, p_agent, p_action, p_amount, p_merchant, p_counterparty, p_score,
    coalesce(p_reasons, '{}'), p_model_version, p_source, p_latency_ms, p_decision,
    coalesce(p_is_probe, false), p_ledger_entry, p_approval
  )
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.record_risk_check(uuid, uuid, text, bigint, uuid, uuid, numeric, text[], text, text, integer, text, boolean, uuid, uuid) from public, anon, authenticated;
grant execute on function public.record_risk_check(uuid, uuid, text, bigint, uuid, uuid, numeric, text[], text, text, integer, text, boolean, uuid, uuid) to service_role;
