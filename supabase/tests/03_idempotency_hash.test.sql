begin;
select plan(5);

-- Replays are bound to the request body: a reused Idempotency-Key with a different hash must conflict,
-- and must never move money. Seed balances: sender 25000, recipient 40000 (see 02_money).
insert into public.agents (id, owner_id, name) values ('ab000000-0000-4000-8000-000000000009', '11111111-1111-4111-8111-111111111111', 'Hash test agent');

-- 1. first execution succeeds and stores the hash atomically with the ledger write
select lives_ok(
  $$select public.wallet_transfer('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222', 500, 'ab000000-0000-4000-8000-000000000009','hash test',0,'{}','silent','idem-hash-1','hash-body-a')$$,
  'first transfer with a body hash succeeds'
);

-- 2. same key, same hash: replay returns the original result
select lives_ok(
  $$select public.wallet_transfer('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222', 500, 'ab000000-0000-4000-8000-000000000009','hash test',0,'{}','silent','idem-hash-1','hash-body-a')$$,
  'replay with the same body hash returns the stored result'
);

-- 3. same key, different hash: conflict, raised before any money moves
select throws_ok(
  $$select public.wallet_transfer('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222', 9000, 'ab000000-0000-4000-8000-000000000009','other',0,'{}','silent','idem-hash-1','hash-body-b')$$,
  'P0001', 'IDEMPOTENCY_CONFLICT', 'reused key with a different body hash is rejected'
);

-- 4. only the first execution moved money: sender 25000 - 500
select is(
  (select balance_cents from public.wallets where user_id = '11111111-1111-4111-8111-111111111111'),
  24500::bigint,
  'sender debited exactly once across replay and conflict'
);

-- 5. recipient 40000 + 500
select is(
  (select balance_cents from public.wallets where user_id = '22222222-2222-4222-8222-222222222222'),
  40500::bigint,
  'recipient credited exactly once across replay and conflict'
);

select * from finish();
rollback;
