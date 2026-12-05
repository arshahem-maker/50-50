-- Atomic money functions. All SECURITY DEFINER, pinned search_path, row locks, service_role only.
-- Amounts are integer cents. Negative ledger amount = money out.

create or replace function public.daily_spent(p_user uuid)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(-amount_cents), 0)::bigint
  from public.ledger_entries
  where user_id = p_user
    and kind in ('purchase', 'transfer_out')
    and status in ('settled', 'pending')
    and amount_cents < 0
    and created_at >= (date_trunc('day', now() at time zone 'Europe/Rome') at time zone 'Europe/Rome');
$$;

-- Locks the wallets of both users in a deterministic order (lowest uuid first).
create or replace function public.wallet_transfer(
  p_from_user uuid, p_to_user uuid, p_amount bigint, p_agent uuid, p_request text,
  p_risk numeric, p_reasons text[], p_decision text, p_idem text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing jsonb;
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

  -- Idempotency: after locking, check whether this key already executed.
  select response into v_existing from public.idempotency_keys where key = p_idem;
  if v_existing is not null then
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

  insert into public.idempotency_keys (key, agent_id, response)
  values (p_idem, p_agent, jsonb_build_object('ledger_id', v_ledger_out));

  return v_ledger_out;
end;
$$;

-- Checks mandate validity, locks wallet, debits, writes ledger. Single-use mandates are marked used.
create or replace function public.wallet_purchase(
  p_user uuid, p_agent uuid, p_mandate uuid, p_amount bigint, p_offer uuid,
  p_risk numeric, p_reasons text[], p_decision text, p_stripe_ref text, p_idem text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing jsonb;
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

  select response into v_existing from public.idempotency_keys where key = p_idem;
  if v_existing is not null then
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

  insert into public.idempotency_keys (key, agent_id, response)
  values (p_idem, p_agent, jsonb_build_object('ledger_id', v_ledger));

  return v_ledger;
end;
$$;

-- Records a pending top-up. Pending money is not spendable until settled.
create or replace function public.wallet_topup_pending(p_user uuid, p_amount bigint, p_stripe_ref text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ledger uuid;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;
  perform 1 from public.wallets where user_id = p_user for update;
  update public.wallets set pending_cents = pending_cents + p_amount where user_id = p_user;
  insert into public.ledger_entries (user_id, kind, amount_cents, counterparty_label, decision, status, stripe_ref)
  values (p_user, 'topup', p_amount, 'SEPA top-up', 'policy', 'pending', p_stripe_ref)
  returning id into v_ledger;
  return v_ledger;
end;
$$;

-- Settles a pending top-up from a Stripe webhook. Idempotent: a non-pending row is left alone.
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
  if not found or v_row.status <> 'pending' then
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

-- Kill switch: pauses spending, revokes active mandates, optionally revokes agent keys.
create or replace function public.kill_switch(p_user uuid, p_revoke_keys boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.spend_limits set paused = true where user_id = p_user;
  update public.mandates set status = 'revoked' where user_id = p_user and status = 'active';
  if p_revoke_keys then
    update public.agent_keys set revoked_at = now()
    where revoked_at is null
      and agent_id in (select id from public.agents where owner_id = p_user);
  end if;
end;
$$;

revoke all on function public.daily_spent(uuid) from public, anon, authenticated;
revoke all on function public.wallet_transfer(uuid, uuid, bigint, uuid, text, numeric, text[], text, text) from public, anon, authenticated;
revoke all on function public.wallet_purchase(uuid, uuid, uuid, bigint, uuid, numeric, text[], text, text, text) from public, anon, authenticated;
revoke all on function public.wallet_topup_pending(uuid, bigint, text) from public, anon, authenticated;
revoke all on function public.wallet_topup_settle(text, boolean) from public, anon, authenticated;
revoke all on function public.kill_switch(uuid, boolean) from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.daily_spent(uuid) to service_role;
grant execute on function public.wallet_transfer(uuid, uuid, bigint, uuid, text, numeric, text[], text, text) to service_role;
grant execute on function public.wallet_purchase(uuid, uuid, uuid, bigint, uuid, numeric, text[], text, text, text) to service_role;
grant execute on function public.wallet_topup_pending(uuid, bigint, text) to service_role;
grant execute on function public.wallet_topup_settle(text, boolean) to service_role;
grant execute on function public.kill_switch(uuid, boolean) to service_role;
