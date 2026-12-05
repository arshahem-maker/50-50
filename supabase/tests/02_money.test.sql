begin;
select plan(28);

-- Test agent for Arsh
insert into public.agents (id, owner_id, name) values ('ab000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'Test agent');
\set arsh '''11111111-1111-4111-8111-111111111111'''
\set maya '''22222222-2222-4222-8222-222222222222'''

-- 1. transfer moves money atomically
select public.wallet_transfer('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', 1000, 'ab000000-0000-4000-8000-000000000001', 'send to maya', 0.05, '{}', 'silent', 'idem-t1');
select is((select balance_cents from public.wallets where user_id = '11111111-1111-4111-8111-111111111111'), 24000::bigint, 'sender debited');
select is((select balance_cents from public.wallets where user_id = '22222222-2222-4222-8222-222222222222'), 41000::bigint, 'recipient credited');
select is((select count(*)::int from public.ledger_entries where kind = 'transfer_out'), 1, 'one transfer_out row');
select is((select count(*)::int from public.ledger_entries where kind = 'transfer_in'), 1, 'one transfer_in row');
select is((select sum(amount_cents)::bigint from public.ledger_entries where kind in ('transfer_out','transfer_in')), 0::bigint, 'transfer ledger rows net to zero');

-- 2. insufficient funds rejected, nothing moves
update public.spend_limits set daily_cap_cents = 9000000000 where user_id = '11111111-1111-4111-8111-111111111111';
select throws_ok(
  $$select public.wallet_transfer('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222', 999999999, 'ab000000-0000-4000-8000-000000000001','x',0,'{}','silent','idem-t2')$$,
  'P0001', 'INSUFFICIENT_FUNDS', 'insufficient funds rejected'
);
select is((select balance_cents from public.wallets where user_id = '11111111-1111-4111-8111-111111111111'), 24000::bigint, 'balance unchanged after rejection');
update public.spend_limits set daily_cap_cents = 25000 where user_id = '11111111-1111-4111-8111-111111111111';

-- 3. idempotent on the same key: same ledger id, no extra money moved
select is(
  public.wallet_transfer('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222', 1000, 'ab000000-0000-4000-8000-000000000001','send to maya',0.05,'{}','silent','idem-t1'),
  (select id from public.ledger_entries where kind = 'transfer_out' limit 1),
  'replay with same key returns original ledger id'
);
select is((select balance_cents from public.wallets where user_id = '11111111-1111-4111-8111-111111111111'), 24000::bigint, 'replay does not debit again');

-- 4. kill switch blocks transfers
update public.spend_limits set paused = true where user_id = '11111111-1111-4111-8111-111111111111';
select throws_ok(
  $$select public.wallet_transfer('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222', 100, 'ab000000-0000-4000-8000-000000000001','x',0,'{}','silent','idem-t3')$$,
  'P0001', 'KILL_SWITCH', 'paused account cannot transfer'
);
update public.spend_limits set paused = false where user_id = '11111111-1111-4111-8111-111111111111';

-- 5. daily cap blocks transfers that would exceed it
update public.spend_limits set daily_cap_cents = 1500 where user_id = '11111111-1111-4111-8111-111111111111';
select throws_ok(
  $$select public.wallet_transfer('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222', 1000, 'ab000000-0000-4000-8000-000000000001','x',0,'{}','silent','idem-t4')$$,
  'P0001', 'DAILY_CAP', 'daily cap enforced (1000 spent + 1000 > 1500)'
);
update public.spend_limits set daily_cap_cents = 25000 where user_id = '11111111-1111-4111-8111-111111111111';

-- 6. invalid amounts and self transfers rejected
select throws_ok($$select public.wallet_transfer('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222', 0, 'ab000000-0000-4000-8000-000000000001','x',0,'{}','silent','idem-t5')$$, 'P0001', 'INVALID_AMOUNT', 'zero amount rejected');
select throws_ok($$select public.wallet_transfer('11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111', 1, 'ab000000-0000-4000-8000-000000000001','x',0,'{}','silent','idem-t6')$$, 'P0001', 'SELF_TRANSFER', 'self transfer rejected');

-- 7. purchase with mandate: silent success, single-use mandate marked used
insert into public.mandates (id, user_id, agent_id, intent_text, max_cents, expires_at, single_use)
values ('ca000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'ab000000-0000-4000-8000-000000000001', 'weekly groceries', 5000, now() + interval '1 hour', true);
select public.wallet_purchase('11111111-1111-4111-8111-111111111111','ab000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000001', 4290,
  (select id from public.offers where title = 'Weekly grocery basket'), 0.10, '{}', 'silent', 'pi_test_1', 'idem-p1');
select is((select status from public.mandates where id = 'ca000000-0000-4000-8000-000000000001'), 'used', 'single-use mandate marked used');
select is((select balance_cents from public.wallets where user_id = '11111111-1111-4111-8111-111111111111'), 19710::bigint, 'purchase debits wallet (24000 - 4290)');

-- 8. the same single-use mandate cannot be used again
select throws_ok(
  $$select public.wallet_purchase('11111111-1111-4111-8111-111111111111','ab000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000001', 4290,
     (select id from public.offers where title = 'Weekly grocery basket'), 0.1, '{}', 'silent', null, 'idem-p2')$$,
  'P0001', 'MANDATE_NOT_ACTIVE', 'used mandate rejected'
);

-- 9. expired, over-limit, wrong price, and out-of-scope merchant
insert into public.mandates (id, user_id, agent_id, intent_text, max_cents, expires_at, single_use)
values ('ca000000-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'ab000000-0000-4000-8000-000000000001', 'expired', 5000, now() - interval '1 minute', true);
select throws_ok(
  $$select public.wallet_purchase('11111111-1111-4111-8111-111111111111','ab000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000002', 780,
     (select id from public.offers where title = 'Organic salad kit'), 0.1, '{}', 'silent', null, 'idem-p3')$$,
  'P0001', 'MANDATE_EXPIRED', 'expired mandate rejected'
);
insert into public.mandates (id, user_id, agent_id, intent_text, max_cents, expires_at, single_use)
values ('ca000000-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111', 'ab000000-0000-4000-8000-000000000001', 'small', 500, now() + interval '1 hour', true);
select throws_ok(
  $$select public.wallet_purchase('11111111-1111-4111-8111-111111111111','ab000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000003', 780,
     (select id from public.offers where title = 'Organic salad kit'), 0.1, '{}', 'silent', null, 'idem-p4')$$,
  'P0001', 'OUTSIDE_MANDATE', 'amount above mandate max rejected'
);
insert into public.mandates (id, user_id, agent_id, intent_text, max_cents, expires_at, single_use, category)
values ('ca000000-0000-4000-8000-000000000004', '11111111-1111-4111-8111-111111111111', 'ab000000-0000-4000-8000-000000000001', 'groceries only', 5000, now() + interval '1 hour', true, 'groceries');
select throws_ok(
  $$select public.wallet_purchase('11111111-1111-4111-8111-111111111111','ab000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000004', 990,
     (select id from public.offers where title = 'Phone case'), 0.1, '{}', 'silent', null, 'idem-p5')$$,
  'P0001', 'OUTSIDE_MANDATE', 'mandate scoped to groceries rejects electronics'
);
select throws_ok(
  $$select public.wallet_purchase('11111111-1111-4111-8111-111111111111','ab000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000004', 1000,
     (select id from public.offers where title = 'Organic salad kit'), 0.1, '{}', 'silent', null, 'idem-p6')$$,
  'P0001', 'PRICE_MISMATCH', 'charged amount must equal offer price'
);

-- 10. ledger is append-only
select throws_ok(
  $$update public.ledger_entries set amount_cents = -1 where kind = 'transfer_out'$$,
  'P0001', null, 'ledger UPDATE is rejected'
);
select throws_ok(
  $$delete from public.ledger_entries where kind = 'transfer_out'$$,
  'P0001', null, 'ledger DELETE is rejected'
);

-- 11. top-ups: pending is not spendable, settlement credits balance once
select public.wallet_topup_pending('22222222-2222-4222-8222-222222222222', 20000, 'pi_topup_1');
select is((select pending_cents from public.wallets where user_id = '22222222-2222-4222-8222-222222222222'), 20000::bigint, 'pending top-up held as pending');
select is((select balance_cents from public.wallets where user_id = '22222222-2222-4222-8222-222222222222'), 41000::bigint, 'pending top-up not spendable');
select public.wallet_topup_settle('pi_topup_1', true);
select is((select balance_cents from public.wallets where user_id = '22222222-2222-4222-8222-222222222222'), 61000::bigint, 'settled top-up credits balance');
select public.wallet_topup_settle('pi_topup_1', true);
select is((select balance_cents from public.wallets where user_id = '22222222-2222-4222-8222-222222222222'), 61000::bigint, 'duplicate settle is a no-op');

-- 12. kill switch revokes active mandates
insert into public.mandates (id, user_id, agent_id, intent_text, max_cents, expires_at, single_use)
values ('ca000000-0000-4000-8000-000000000005', '22222222-2222-4222-8222-222222222222', 'ab000000-0000-4000-8000-000000000001', 'x', 100, now() + interval '1 hour', true);
select public.kill_switch('22222222-2222-4222-8222-222222222222', false);
select is((select status from public.mandates where id = 'ca000000-0000-4000-8000-000000000005'), 'revoked', 'kill switch revokes active mandates');
select is((select paused from public.spend_limits where user_id = '22222222-2222-4222-8222-222222222222'), true, 'kill switch pauses spending');

select * from finish();
rollback;
