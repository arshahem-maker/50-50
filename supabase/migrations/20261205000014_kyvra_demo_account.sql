-- Kyvra public demo account (ADR 0012). TEST MODE ONLY: the balance is test money and no Stripe
-- object is attached, so nothing here can ever be charged or paid out.
--
-- No secret is in this file. The password is stored only as a bcrypt hash and the agent key only as a
-- SHA-256 hash with its non-secret prefix, exactly as the platform stores them. The plaintext values
-- are server-only env vars on Vercel: DEMO_ACCOUNT_PASSWORD and AGENT_WALLET_DEMO_API_KEY.
--
-- Idempotent and keyed by email. If a project does not allow writing auth.users from a migration, the
-- block logs a notice and skips: create the user in the dashboard with the same email, then re-run
-- this block in the SQL editor to provision it.

do $demo$
declare
  v_email constant text := 'demo@kyvra.test';
  v_ref constant text := 'kyvra_demo_seed_1';
  v_user uuid;
  v_agent uuid;
begin
  select id into v_user from auth.users where email = v_email;

  if v_user is null then
    begin
      insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, email_change, email_change_token_new, recovery_token
      ) values (
        '00000000-0000-0000-0000-000000000000', '33333333-3333-4333-8333-333333333333',
        'authenticated', 'authenticated', v_email,
        '$2a$10$su6L0eXGSOBZhtHSMaHDcO.hECvPBoTNGRf31a2bl90kKikYd3rwi', now(),
        '{"provider":"email","providers":["email"]}', '{"handle":"kyvra.demo","display_name":"Kyvra demo"}',
        now(), now(), '', '', '', ''
      )
      returning id into v_user;

      insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (
        v_user::text, v_user,
        jsonb_build_object('sub', v_user::text, 'email', v_email, 'email_verified', true),
        'email', now(), now(), now()
      );
    exception when insufficient_privilege then
      raise notice 'Kyvra demo: auth.users is not writable here. Create % in the dashboard, then re-run this block.', v_email;
      return;
    end;
  end if;

  -- The handle_new_user trigger created profile, wallet, top-up policy and spend limits.
  update public.profiles set onboarded = true where id = v_user;

  -- Bank already connected: a test SEPA mandate (Stripe test IBAN ending 3000) with no Stripe objects.
  if not exists (select 1 from public.funding_sources where user_id = v_user and mandate_status = 'active') then
    insert into public.funding_sources (user_id, iban_last4, mandate_status) values (v_user, '3000', 'active');
  end if;

  -- Manual top-ups only, so the runner never tries to charge the placeholder bank.
  update public.topup_policies set mode = 'manual' where user_id = v_user;

  -- Silent up to EUR 50; a EUR 600 daily cap so a full day of demos fits. Risk thresholds stay at 0.35 / 0.80.
  update public.spend_limits set silent_cap_cents = 5000, daily_cap_cents = 60000 where user_id = v_user;

  -- EUR 1,000 of test money through the normal top-up path, so it appears in the ledger like any top-up.
  if not exists (select 1 from public.ledger_entries where stripe_ref = v_ref) then
    perform public.wallet_topup_pending(v_user, 100000, v_ref);
    perform public.wallet_topup_settle(v_ref, true);
  end if;

  -- The demo shopping agent used by the marketplace and the Ask Claude panel.
  select id into v_agent from public.agents where owner_id = v_user and name = 'Kyvra shopper';
  if v_agent is null then
    insert into public.agents (owner_id, name) values (v_user, 'Kyvra shopper') returning id into v_agent;
  end if;
  if not exists (select 1 from public.agent_keys where prefix = 'aw_test_sq6b4h') then
    insert into public.agent_keys (agent_id, prefix, key_hash)
    values (v_agent, 'aw_test_sq6b4h', 'e0f5728096ab688f60df1e261615b2db3d72b8a7f299d865cfeca3bea658bdad');
  end if;
end;
$demo$;
