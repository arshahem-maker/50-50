begin;
select plan(17);

-- Table shape and privileges
select is((select relrowsecurity from pg_class where oid = 'public.risk_checks'::regclass), true, 'risk_checks has RLS enabled');
select is(has_table_privilege('anon', 'public.risk_checks', 'select'), false, 'anon has no privileges on risk_checks');
select is(has_table_privilege('authenticated', 'public.risk_checks', 'select'), true, 'authenticated can select risk_checks');
select is(has_table_privilege('authenticated', 'public.risk_checks', 'insert'), false, 'authenticated cannot insert risk_checks');
select is(has_table_privilege('authenticated', 'public.risk_checks', 'update'), false, 'authenticated cannot update risk_checks');
select is(has_table_privilege('authenticated', 'public.risk_checks', 'delete'), false, 'authenticated cannot delete risk_checks');

-- Function privileges
select is(has_function_privilege('authenticated', 'public.record_risk_check(uuid,uuid,text,bigint,uuid,uuid,numeric,text[],text,text,integer,text,boolean,uuid,uuid)', 'execute'), false, 'authenticated cannot execute record_risk_check');
select is(has_function_privilege('anon', 'public.record_risk_check(uuid,uuid,text,bigint,uuid,uuid,numeric,text[],text,text,integer,text,boolean,uuid,uuid)', 'execute'), false, 'anon cannot execute record_risk_check');
select is(has_function_privilege('service_role', 'public.record_risk_check(uuid,uuid,text,bigint,uuid,uuid,numeric,text[],text,text,integer,text,boolean,uuid,uuid)', 'execute'), true, 'service_role can execute record_risk_check');

-- Constraints (raised by the table, so they hold even if the function is bypassed)
select throws_ok(
  $$insert into public.risk_checks (user_id, action, amount_cents, score, model_version, source, decision) values ('11111111-1111-4111-8111-111111111111','purchase',1,-0.1,'v','stub','silent')$$,
  '23514', null, 'score below 0 is rejected'
);
select throws_ok(
  $$insert into public.risk_checks (user_id, action, amount_cents, score, model_version, source, decision) values ('11111111-1111-4111-8111-111111111111','purchase',1,1.1,'v','stub','silent')$$,
  '23514', null, 'score above 1 is rejected'
);
select throws_ok(
  $$insert into public.risk_checks (user_id, action, amount_cents, score, model_version, source, decision) values ('11111111-1111-4111-8111-111111111111','purchase',1,0.2,'v','fallback','silent')$$,
  '23514', null, 'unknown source is rejected'
);
select throws_ok(
  $$insert into public.risk_checks (user_id, action, amount_cents, score, model_version, source, decision, reason_codes) values ('11111111-1111-4111-8111-111111111111','purchase',1,0.2,'v','stub','silent', array_fill('X'::text, array[21]))$$,
  '23514', null, 'more than 20 reason codes is rejected'
);

-- Function-level validation and cross-user isolation (as the owner, via the service path)
select throws_ok(
  $$select public.record_risk_check('11111111-1111-4111-8111-111111111111', null, 'purchase', -5, null, null, 0.2, '{}', 'v', 'stub', 1, 'silent', false, null, null)$$,
  'P0001', 'INVALID_AMOUNT', 'record_risk_check rejects a negative amount'
);
select lives_ok(
  $$select public.record_risk_check('11111111-1111-4111-8111-111111111111', null, 'purchase', 1000, null, null, 0.2, '{}', 'rules-stub-1', 'stub', 3, 'silent', false, null, null)$$,
  'record_risk_check writes a valid row'
);
select is((select count(*)::int from public.risk_checks where user_id = '11111111-1111-4111-8111-111111111111'), 1, 'the row is attributed to the requested user');
select is((select count(*)::int from public.risk_checks where user_id = '22222222-2222-4222-8222-222222222222'), 0, 'other users do not see or receive the row');

select * from finish();
rollback;
