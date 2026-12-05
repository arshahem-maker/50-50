-- Audit follow-up: closes the remaining money-path findings.
--  * A key row without a ledger id (in-progress claim or failed tombstone) is a conflict, never a replay.
--  * Top-ups reserve a pending ledger row under the wallet lock before Stripe is called (cap enforced
--    atomically), attach the PaymentIntent id afterwards, and cancel the reservation on failure.
--  * A settle for an unknown reference raises, so Stripe retries the webhook after the row exists.
--  * Agent-side money-table writes (blocked attempts, mandates, agent revocation) move into functions.

-- Atomic idempotency: the request hash is stored in the same transaction as the money movement,
-- and a replay is compared against it under the wallet lock. Closes the race where two requests with
-- the same Idempotency-Key and different bodies could both execute, and the hash was written after
-- the money function had already committed.
--
-- Signatures change (new trailing p_request_hash, default null), so the old overloads are dropped first.
-- A null p_request_hash skips the body comparison; approval-scoped keys ('approval-<id>') use that.

drop function if exists public.wallet_transfer(uuid, uuid, bigint, uuid, text, numeric, text[], text, text);
drop function if exists public.wallet_purchase(uuid, uuid, uuid, bigint, uuid, numeric, text[], text, text, text);

create or replace function public.wallet_transfer(
  p_from_user uuid, p_to_user uuid, p_amount bigint, p_agent uuid, p_request text,
  p_risk numeric, p_reasons text[], p_decision text, p_idem text, p_request_hash text default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing jsonb;
  v_stored_hash text;
  v_first uuid;
  v_limits public.spend_limits%rowtype;
  v_from public.wallets%rowtype;
  v_to public.wallets%rowtype;
  v_ledger_out uuid;
  v_label text;
begin
  if p_amount is null or p_amount <= 0 or p_amount > 9007199254740991 then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;
  if p_from_user = p_to_user then
    raise exception 'SELF_TRANSFER' using errcode = 'P0001';
  end if;

  -- Deadlock avoidance: lock both wallets in uuid order.
  v_first := least(p_from_user, p_to_user);
  perform 1 from public.wallets where user_id = v_first for update;
  perform 1 from public.wallets where user_id = greatest(p_from_user, p_to_user) for update;

  -- Idempotency under the lock: a reused key must carry the same body hash, else it is a conflict.
  select response, request_hash into v_existing, v_stored_hash
  from public.idempotency_keys where key = p_idem;
  if v_existing is not null then
    if v_stored_hash is not null and p_request_hash is not null and v_stored_hash <> p_request_hash then
      raise exception 'IDEMPOTENCY_CONFLICT' using errcode = 'P0001';
    end if;
    if v_existing ->> 'ledger_id' is null then
      raise exception 'IDEMPOTENCY_CONFLICT' using errcode = 'P0001';
    end if;
    return (v_existing ->> 'ledger_id')::uuid;
  end if;

  select * into v_limits from public.spend_limits where user_id = p_from_user;
  if v_limits.paused then
    raise exception 'KILL_SWITCH' using errcode = 'P0001';
  end if;
  if public.daily_spent(p_from_user) + p_amount > v_limits.daily_cap_cents then
    raise exception 'DAILY_CAP' using errcode = 'P0001';
  end if;

  select * into v_from from public.wallets where user_id = p_from_user;
  select * into v_to from public.wallets where user_id = p_to_user;
  if v_from.balance_cents < p_amount then
    raise exception 'INSUFFICIENT_FUNDS' using errcode = 'P0001';
  end if;

  update public.wallets set balance_cents = balance_cents - p_amount where user_id = p_from_user;
  update public.wallets set balance_cents = balance_cents + p_amount where user_id = p_to_user;

  select handle::text into v_label from public.profiles where id = p_to_user;

  insert into public.ledger_entries (
    user_id, agent_id, kind, amount_cents, counterparty_label, request_text,
    risk_score, reason_codes, decision, status
  ) values (
    p_from_user, p_agent, 'transfer_out', -p_amount, '@' || v_label, coalesce(p_request, ''),
    p_risk, coalesce(p_reasons, '{}'), p_decision, 'settled'
  ) returning id into v_ledger_out;

  insert into public.ledger_entries (
    user_id, agent_id, kind, amount_cents, counterparty_label, request_text,
    risk_score, reason_codes, decision, status
  )
  select p_to_user, p_agent, 'transfer_in', p_amount, '@' || (select handle::text from public.profiles where id = p_from_user),
         coalesce(p_request, ''), p_risk, coalesce(p_reasons, '{}'), 'policy', 'settled';

  -- Counterparty stats (create the relationship row if it does not exist).
  insert into public.counterparties (owner_id, target_user_id, trust, transfer_count)
  values (p_from_user, p_to_user, 'new', 1)
  on conflict (owner_id, target_user_id)
  do update set transfer_count = public.counterparties.transfer_count + 1;

  insert into public.idempotency_keys (key, agent_id, response, request_hash)
  values (p_idem, p_agent, jsonb_build_object('ledger_id', v_ledger_out), p_request_hash);

  return v_ledger_out;
end;
$$;

create or replace function public.wallet_purchase(
  p_user uuid, p_agent uuid, p_mandate uuid, p_amount bigint, p_offer uuid,
  p_risk numeric, p_reasons text[], p_decision text, p_stripe_ref text, p_idem text,
  p_request_hash text default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing jsonb;
  v_stored_hash text;
  v_mandate public.mandates%rowtype;
  v_offer public.offers%rowtype;
  v_merchant_category text;
  v_limits public.spend_limits%rowtype;
  v_wallet public.wallets%rowtype;
  v_ledger uuid;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;

  perform 1 from public.wallets where user_id = p_user for update;

  -- Idempotency under the lock: a reused key must carry the same body hash, else it is a conflict.
  select response, request_hash into v_existing, v_stored_hash
  from public.idempotency_keys where key = p_idem;
  if v_existing is not null then
    if v_stored_hash is not null and p_request_hash is not null and v_stored_hash <> p_request_hash then
      raise exception 'IDEMPOTENCY_CONFLICT' using errcode = 'P0001';
    end if;
    if v_existing ->> 'ledger_id' is null then
      raise exception 'IDEMPOTENCY_CONFLICT' using errcode = 'P0001';
    end if;
    return (v_existing ->> 'ledger_id')::uuid;
  end if;

  select * into v_mandate from public.mandates where id = p_mandate for update;
  if not found or v_mandate.user_id <> p_user or v_mandate.agent_id <> p_agent then
    raise exception 'MANDATE_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_mandate.status <> 'active' then
    raise exception 'MANDATE_NOT_ACTIVE' using errcode = 'P0001';
  end if;
  if v_mandate.expires_at <= now() then
    -- Expiry is also reported by agent-api when it reads mandates; no write here, because a raise would roll it back.
    raise exception 'MANDATE_EXPIRED' using errcode = 'P0001';
  end if;
  if p_amount > v_mandate.max_cents then
    raise exception 'OUTSIDE_MANDATE' using errcode = 'P0001';
  end if;

  select * into v_offer from public.offers where id = p_offer;
  if not found or not v_offer.active then
    raise exception 'OFFER_NOT_FOUND' using errcode = 'P0001';
  end if;
  if p_amount <> v_offer.price_cents then
    raise exception 'PRICE_MISMATCH' using errcode = 'P0001';
  end if;
  select category into v_merchant_category from public.merchants where id = v_offer.merchant_id;
  if v_mandate.merchant_id is not null and v_mandate.merchant_id <> v_offer.merchant_id then
    raise exception 'OUTSIDE_MANDATE' using errcode = 'P0001';
  end if;
  if v_mandate.category is not null and v_mandate.category <> v_merchant_category then
    raise exception 'OUTSIDE_MANDATE' using errcode = 'P0001';
  end if;

  select * into v_limits from public.spend_limits where user_id = p_user;
  if v_limits.paused then
    raise exception 'KILL_SWITCH' using errcode = 'P0001';
  end if;
  if public.daily_spent(p_user) + p_amount > v_limits.daily_cap_cents then
    raise exception 'DAILY_CAP' using errcode = 'P0001';
  end if;

  select * into v_wallet from public.wallets where user_id = p_user;
  if v_wallet.balance_cents < p_amount then
    raise exception 'INSUFFICIENT_FUNDS' using errcode = 'P0001';
  end if;

  update public.wallets set balance_cents = balance_cents - p_amount where user_id = p_user;

  if v_mandate.single_use then
    update public.mandates set status = 'used' where id = p_mandate;
  end if;

  insert into public.ledger_entries (
    user_id, agent_id, kind, amount_cents, counterparty_label, mandate_id,
    request_text, risk_score, reason_codes, decision, status, stripe_ref
  ) values (
    p_user, p_agent, 'purchase', -p_amount, v_offer.title, p_mandate,
    v_mandate.intent_text, p_risk, coalesce(p_reasons, '{}'), p_decision, 'settled', p_stripe_ref
  ) returning id into v_ledger;

  insert into public.idempotency_keys (key, agent_id, response, request_hash)
  values (p_idem, p_agent, jsonb_build_object('ledger_id', v_ledger), p_request_hash);

  return v_ledger;
end;
$$;


-- Reserves a pending top-up under the wallet lock. Caps are checked here, not in the Edge Function.
create or replace function public.wallet_topup_reserve(
  p_user uuid, p_amount bigint, p_unsettled_cap bigint, p_max_per_day int, p_day_start timestamptz
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wallet public.wallets%rowtype;
  v_today int;
  v_ledger uuid;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;
  select * into v_wallet from public.wallets where user_id = p_user for update;
  if not found then
    raise exception 'WALLET_NOT_FOUND' using errcode = 'P0001';
  end if;
  select count(*)::int into v_today from public.ledger_entries
  where user_id = p_user and kind = 'topup' and status <> 'failed' and created_at >= p_day_start;
  if v_today >= p_max_per_day then
    raise exception 'DAILY_CAP' using errcode = 'P0001', hint = 'CAP_PER_DAY';
  end if;
  if v_wallet.pending_cents + p_amount > p_unsettled_cap then
    raise exception 'DAILY_CAP' using errcode = 'P0001', hint = 'CAP_UNSETTLED';
  end if;
  update public.wallets set pending_cents = pending_cents + p_amount where user_id = p_user;
  insert into public.ledger_entries (user_id, kind, amount_cents, counterparty_label, decision, status, stripe_ref)
  values (p_user, 'topup', p_amount, 'SEPA top-up', 'policy', 'pending', null)
  returning id into v_ledger;
  return v_ledger;
end;
$$;

-- Attaches the PaymentIntent id to a reserved top-up. Only a reservation without a reference qualifies.
create or replace function public.wallet_topup_attach_ref(p_ledger uuid, p_stripe_ref text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.ledger_entries set stripe_ref = p_stripe_ref
  where id = p_ledger and kind = 'topup' and status = 'pending' and stripe_ref is null;
  if not found then
    raise exception 'TOPUP_NOT_RESERVED' using errcode = 'P0001';
  end if;
end;
$$;

-- Releases a reservation whose PaymentIntent was never created. Restores the pending total.
create or replace function public.wallet_topup_cancel(p_ledger uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.ledger_entries%rowtype;
begin
  select * into v_row from public.ledger_entries where id = p_ledger for update;
  if not found or v_row.kind <> 'topup' or v_row.status <> 'pending' or v_row.stripe_ref is not null then
    return;
  end if;
  perform 1 from public.wallets where user_id = v_row.user_id for update;
  perform set_config('agent_wallet.settling', 'on', true);
  update public.ledger_entries set status = 'failed' where id = v_row.id;
  perform set_config('agent_wallet.settling', 'off', true);
  update public.wallets set pending_cents = pending_cents - v_row.amount_cents where user_id = v_row.user_id;
end;
$$;

-- Settles a top-up from a webhook. Unknown reference raises so Stripe retries; already settled is a no-op.
create or replace function public.wallet_topup_settle(p_stripe_ref text, p_success boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.ledger_entries%rowtype;
begin
  select * into v_row from public.ledger_entries
  where stripe_ref = p_stripe_ref and kind = 'topup'
  for update;
  if not found then
    raise exception 'TOPUP_NOT_RECORDED' using errcode = 'P0001';
  end if;
  if v_row.status <> 'pending' then
    return;
  end if;

  perform 1 from public.wallets where user_id = v_row.user_id for update;
  perform set_config('agent_wallet.settling', 'on', true);
  update public.ledger_entries set status = case when p_success then 'settled' else 'failed' end
  where id = v_row.id;
  perform set_config('agent_wallet.settling', 'off', true);

  update public.wallets
  set pending_cents = pending_cents - v_row.amount_cents,
      balance_cents = balance_cents + case when p_success then v_row.amount_cents else 0 end
  where user_id = v_row.user_id;
end;
$$;

-- Agent-side writes, previously direct table inserts and updates from Edge Functions.
create or replace function public.agent_record_blocked(
  p_user uuid, p_agent uuid, p_kind text, p_amount bigint, p_label text, p_mandate uuid,
  p_request text, p_risk numeric, p_reasons text[]
) returns void
language sql
security definer
set search_path = public
as $$
  insert into public.ledger_entries (
    user_id, agent_id, kind, amount_cents, counterparty_label, mandate_id,
    request_text, risk_score, reason_codes, decision, status
  ) values (
    p_user, p_agent, p_kind, p_amount, p_label, p_mandate,
    coalesce(p_request, ''), p_risk, coalesce(p_reasons, '{}'), 'blocked', 'failed'
  );
$$;

create or replace function public.agent_create_mandate(
  p_user uuid, p_agent uuid, p_intent text, p_max bigint, p_merchant uuid, p_category text, p_expires timestamptz
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if p_max is null or p_max <= 0 then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.agents where id = p_agent and owner_id = p_user and status = 'active') then
    raise exception 'AGENT_NOT_ACTIVE' using errcode = 'P0001';
  end if;
  insert into public.mandates (user_id, agent_id, intent_text, max_cents, merchant_id, category, expires_at)
  values (p_user, p_agent, p_intent, p_max, p_merchant, p_category, p_expires)
  returning id into v_id;
  return v_id;
end;
$$;

-- Revokes an agent, its keys and its active mandates in one transaction.
create or replace function public.revoke_agent(p_owner uuid, p_agent uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.agents where id = p_agent and owner_id = p_owner) then
    raise exception 'AGENT_NOT_FOUND' using errcode = 'P0001';
  end if;
  update public.agents set status = 'revoked' where id = p_agent;
  update public.agent_keys set revoked_at = now() where agent_id = p_agent and revoked_at is null;
  update public.mandates set status = 'revoked' where agent_id = p_agent and status = 'active';
end;
$$;

revoke all on function public.wallet_transfer(uuid, uuid, bigint, uuid, text, numeric, text[], text, text, text) from public, anon, authenticated;
revoke all on function public.wallet_purchase(uuid, uuid, uuid, bigint, uuid, numeric, text[], text, text, text, text) from public, anon, authenticated;
revoke all on function public.wallet_topup_reserve(uuid, bigint, bigint, int, timestamptz) from public, anon, authenticated;
revoke all on function public.wallet_topup_attach_ref(uuid, text) from public, anon, authenticated;
revoke all on function public.wallet_topup_cancel(uuid) from public, anon, authenticated;
revoke all on function public.wallet_topup_settle(text, boolean) from public, anon, authenticated;
revoke all on function public.agent_record_blocked(uuid, uuid, text, bigint, text, uuid, text, numeric, text[]) from public, anon, authenticated;
revoke all on function public.agent_create_mandate(uuid, uuid, text, bigint, uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.revoke_agent(uuid, uuid) from public, anon, authenticated;
grant execute on function public.wallet_transfer(uuid, uuid, bigint, uuid, text, numeric, text[], text, text, text) to service_role;
grant execute on function public.wallet_purchase(uuid, uuid, uuid, bigint, uuid, numeric, text[], text, text, text, text) to service_role;
grant execute on function public.wallet_topup_reserve(uuid, bigint, bigint, int, timestamptz) to service_role;
grant execute on function public.wallet_topup_attach_ref(uuid, text) to service_role;
grant execute on function public.wallet_topup_cancel(uuid) to service_role;
grant execute on function public.wallet_topup_settle(text, boolean) to service_role;
grant execute on function public.agent_record_blocked(uuid, uuid, text, bigint, text, uuid, text, numeric, text[]) to service_role;
grant execute on function public.agent_create_mandate(uuid, uuid, text, bigint, uuid, text, timestamptz) to service_role;
grant execute on function public.revoke_agent(uuid, uuid) to service_role;

-- Ledger guard: additionally allow a reserved top-up (pending, no reference yet) to receive its
-- PaymentIntent id, from the settlement path only. Every other column must stay unchanged.
create or replace function public.ledger_guard()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'LEDGER_APPEND_ONLY: delete is not allowed' using errcode = 'P0001';
  end if;

  if current_setting('agent_wallet.settling', true) = 'on'
     and old.status = 'pending'
     and new.status in ('settled', 'failed')
     and (new.id, new.user_id, new.agent_id, new.kind, new.amount_cents, new.counterparty_label,
          new.mandate_id, new.approval_id, new.request_text, new.risk_score, new.reason_codes,
          new.decision, new.stripe_ref, new.created_at)
       is not distinct from
         (old.id, old.user_id, old.agent_id, old.kind, old.amount_cents, old.counterparty_label,
          old.mandate_id, old.approval_id, old.request_text, old.risk_score, old.reason_codes,
          old.decision, old.stripe_ref, old.created_at) then
    return new;
  end if;

  if current_setting('agent_wallet.settling', true) = 'on'
     and old.status = 'pending' and new.status = 'pending'
     and old.stripe_ref is null and new.stripe_ref is not null
     and (new.id, new.user_id, new.agent_id, new.kind, new.amount_cents, new.counterparty_label,
          new.mandate_id, new.approval_id, new.request_text, new.risk_score, new.reason_codes,
          new.decision, new.created_at)
       is not distinct from
         (old.id, old.user_id, old.agent_id, old.kind, old.amount_cents, old.counterparty_label,
          old.mandate_id, old.approval_id, old.request_text, old.risk_score, old.reason_codes,
          old.decision, old.created_at) then
    return new;
  end if;

  raise exception 'LEDGER_APPEND_ONLY: update is not allowed' using errcode = 'P0001';
end;
$$;

-- attach_ref writes the reference under the settling flag, as the guard requires.
create or replace function public.wallet_topup_attach_ref(p_ledger uuid, p_stripe_ref text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('agent_wallet.settling', 'on', true);
  update public.ledger_entries set stripe_ref = p_stripe_ref
  where id = p_ledger and kind = 'topup' and status = 'pending' and stripe_ref is null;
  perform set_config('agent_wallet.settling', 'off', true);
  if not found then
    raise exception 'TOPUP_NOT_RESERVED' using errcode = 'P0001';
  end if;
end;
$$;
