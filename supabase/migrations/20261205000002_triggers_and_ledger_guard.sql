-- New-user bootstrap, append-only ledger, and updated_at-free helpers.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_handle text := coalesce(new.raw_user_meta_data ->> 'handle', 'u' || left(replace(new.id::text, '-', ''), 10));
begin
  insert into public.profiles (id, handle, display_name)
  values (new.id, v_handle, coalesce(new.raw_user_meta_data ->> 'display_name', v_handle));
  insert into public.wallets (user_id) values (new.id);
  insert into public.topup_policies (user_id) values (new.id);
  insert into public.spend_limits (user_id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Ledger is append-only. The only mutation allowed is a status transition pending -> settled|failed,
-- and only from the SECURITY DEFINER settlement function (wallet_topup_settle), which the trigger
-- recognises by the session setting it sets. Everything else raises.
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

  raise exception 'LEDGER_APPEND_ONLY: update is not allowed' using errcode = 'P0001';
end;
$$;

create trigger ledger_entries_append_only
  before update or delete on public.ledger_entries
  for each row execute function public.ledger_guard();
