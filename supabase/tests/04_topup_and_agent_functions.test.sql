begin;
select plan(7);

-- Seed: user 2222 has a wallet and a topup policy (signup trigger). Reserve, attach, settle, cancel.
update public.topup_policies set unsettled_cap_cents = 50000, max_per_day = 2 where user_id = '22222222-2222-4222-8222-222222222222';

-- 1. reserving raises pending_cents atomically
select public.wallet_topup_reserve('22222222-2222-4222-8222-222222222222', 10000, 50000, 2, now() - interval '1 day');
select is((select pending_cents from public.wallets where user_id = '22222222-2222-4222-8222-222222222222'), 10000::bigint, 'reservation adds to pending');

-- 2. unsettled cap enforced under the lock
select throws_ok(
  $$select public.wallet_topup_reserve('22222222-2222-4222-8222-222222222222', 45000, 50000, 5, now() - interval '1 day')$$,
  'P0001', 'DAILY_CAP', 'reservation over the unsettled cap is rejected'
);

-- 3. settling an unknown reference raises so Stripe retries the webhook
select throws_ok(
  $$select public.wallet_topup_settle('pi_unknown_ref', true)$$,
  'P0001', 'TOPUP_NOT_RECORDED', 'settle for an unknown reference raises'
);

-- 4. attach, then settle credits the balance once
select public.wallet_topup_attach_ref(
  (select id from public.ledger_entries where user_id = '22222222-2222-4222-8222-222222222222' and kind = 'topup' and stripe_ref is null limit 1),
  'pi_test_attach'
);
select public.wallet_topup_settle('pi_test_attach', true);
select public.wallet_topup_settle('pi_test_attach', true);
select is((select balance_cents from public.wallets where user_id = '22222222-2222-4222-8222-222222222222'), 50000::bigint, 'settled top-up credited exactly once (40000 seed + 10000)');

-- 5. cancel releases a reservation with no PaymentIntent
select public.wallet_topup_reserve('22222222-2222-4222-8222-222222222222', 5000, 50000, 5, now() - interval '1 day');
select public.wallet_topup_cancel((select id from public.ledger_entries where user_id = '22222222-2222-4222-8222-222222222222' and kind = 'topup' and stripe_ref is null and status = 'pending' limit 1));
select is((select pending_cents from public.wallets where user_id = '22222222-2222-4222-8222-222222222222'), 0::bigint, 'cancel restores pending_cents');

-- 6. agent revocation is one transaction: agent, keys and mandates
insert into public.agents (id, owner_id, name) values ('ab000000-0000-4000-8000-00000000000a', '22222222-2222-4222-8222-222222222222', 'Revoke test');
insert into public.mandates (id, user_id, agent_id, intent_text, max_cents, expires_at)
values ('ab000000-0000-4000-8000-00000000000b', '22222222-2222-4222-8222-222222222222', 'ab000000-0000-4000-8000-00000000000a', 'x', 1000, now() + interval '1 day');
select public.revoke_agent('22222222-2222-4222-8222-222222222222', 'ab000000-0000-4000-8000-00000000000a');
select is(
  (select (select status from public.agents where id = 'ab000000-0000-4000-8000-00000000000a') || '/' || (select status from public.mandates where id = 'ab000000-0000-4000-8000-00000000000b')),
  'revoked/revoked',
  'revoke_agent revokes the agent and its active mandates'
);

-- 7. revoking another owner's agent is refused
select throws_ok(
  $$select public.revoke_agent('11111111-1111-4111-8111-111111111111', 'ab000000-0000-4000-8000-00000000000a')$$,
  'P0001', 'AGENT_NOT_FOUND', 'cannot revoke an agent owned by someone else'
);

select * from finish();
rollback;
