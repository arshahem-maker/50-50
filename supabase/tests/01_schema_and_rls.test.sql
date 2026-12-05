begin;
select plan(29);

-- Schema exists
select has_table('public', 'profiles', 'profiles exists');
select has_table('public', 'ledger_entries', 'ledger_entries exists');
select has_table('public', 'idempotency_keys', 'idempotency_keys exists');

-- RLS enabled on every public table
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0,
  'every public table has RLS enabled'
);

-- anon can read nothing sensitive
set local role anon;
select throws_ok('select count(*) from public.wallets', '42501', null, 'anon cannot read wallets');
select throws_ok('select count(*) from public.ledger_entries', '42501', null, 'anon cannot read ledger');
select throws_ok('select count(*) from public.agent_keys', '42501', null, 'anon cannot read agent_keys');
-- the catalogue is public (ADR 0010)
select is((select count(*)::int from public.merchants) > 0, true, 'anon can read the merchant catalogue');
select is((select count(*)::int from public.offers) > 0, true, 'anon can read the offer catalogue');
reset role;

-- authenticated as Arsh: sees own rows only
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);

select is((select count(*)::int from public.wallets), 1, 'Arsh sees exactly one wallet (own)');
select is((select count(*)::int from public.wallets where user_id = '22222222-2222-4222-8222-222222222222'), 0, 'Arsh cannot see Maya wallet');
select is((select count(*)::int from public.profiles where id = '22222222-2222-4222-8222-222222222222'), 0, 'Arsh cannot see Maya profile');
select is((select count(*)::int from public.merchants) > 0, true, 'merchants readable by authenticated');
select is((select count(*)::int from public.offers) > 0, true, 'offers readable by authenticated');

-- Client writes to money tables are denied at the grant level
select throws_ok(
  $$update public.wallets set balance_cents = 999999 where user_id = '11111111-1111-4111-8111-111111111111'$$,
  '42501', null, 'client cannot update wallet balance'
);
select throws_ok(
  $$insert into public.ledger_entries (user_id, kind, amount_cents, decision, status) values ('11111111-1111-4111-8111-111111111111','purchase',-1,'silent','settled')$$,
  '42501', null, 'client cannot insert ledger entries'
);
select throws_ok(
  $$insert into public.mandates (user_id, agent_id, intent_text, max_cents, expires_at) values ('11111111-1111-4111-8111-111111111111', gen_random_uuid(), 'x', 1, now())$$,
  '42501', null, 'client cannot insert mandates'
);
select throws_ok(
  $$select count(*) from public.idempotency_keys$$,
  '42501', null, 'client cannot read idempotency keys'
);
select throws_ok(
  $$update public.spend_limits set paused = false where user_id = '11111111-1111-4111-8111-111111111111'$$,
  '42501', null, 'client cannot unpause spend_limits directly'
);

-- Owner can update own spend caps (grant-allowed column)
select lives_ok(
  $$update public.spend_limits set daily_cap_cents = 26000 where user_id = '11111111-1111-4111-8111-111111111111'$$,
  'owner can change own daily cap'
);
reset role;

-- Signup trigger created the bootstrap rows for both demo users
select is((select count(*)::int from public.wallets where user_id = '22222222-2222-4222-8222-222222222222'), 1, 'signup trigger created wallet');
select is((select count(*)::int from public.topup_policies where user_id = '22222222-2222-4222-8222-222222222222'), 1, 'signup trigger created topup policy');
select is((select count(*)::int from public.spend_limits where user_id = '22222222-2222-4222-8222-222222222222'), 1, 'signup trigger created spend limits');

-- Handle format constraint rejects bad handles
select throws_ok(
  $$insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data) values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated','authenticated','bad@agentwallet.test', '{"handle":"A!"}')$$,
  '23514', null, 'invalid handle is rejected by check constraint'
);

-- Single active funding source per user
insert into public.funding_sources (user_id, mandate_status) values ('11111111-1111-4111-8111-111111111111', 'active');
select throws_ok(
  $$insert into public.funding_sources (user_id, mandate_status) values ('11111111-1111-4111-8111-111111111111', 'active')$$,
  '23505', null, 'only one active funding source per user'
);

-- Money columns cannot go negative
select throws_ok(
  $$update public.wallets set balance_cents = -1 where user_id = '11111111-1111-4111-8111-111111111111'$$,
  '23514', null, 'balance cannot be negative'
);

-- Money functions are service-role only
select is(has_function_privilege('authenticated', 'public.wallet_transfer(uuid,uuid,bigint,uuid,text,numeric,text[],text,text,text)', 'execute'), false, 'authenticated cannot execute wallet_transfer');
select is(has_function_privilege('service_role', 'public.wallet_transfer(uuid,uuid,bigint,uuid,text,numeric,text[],text,text,text)', 'execute'), true, 'service_role can execute wallet_transfer');
select is(has_function_privilege('anon', 'public.wallet_purchase(uuid,uuid,uuid,bigint,uuid,numeric,text[],text,text,text,text)', 'execute'), false, 'anon cannot execute wallet_purchase');

select * from finish();
rollback;
