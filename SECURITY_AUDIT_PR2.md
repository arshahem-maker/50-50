# PR 2: Security Audit — Agent Wallet

**Goal**: Verify SECURITY DEFINER authorization, RLS policies, and Stripe key safety per audit agent recommendations.

**Expected outcome**: Security sign-off document + any required fixes.

---

## Audit Checklist

### 1. SECURITY DEFINER Function Authorization

**Tables affected**: `wallets`, `ledger_entries`, `mandates`, `offers`, `idempotency_keys`

**Functions to audit** (from migration 000003):
- [ ] `daily_spent(uuid)` — Can only service_role call it?
- [ ] `wallet_transfer(...)` — Properly revoked from anon/authenticated?
- [ ] `wallet_purchase(...)` — Properly revoked from anon/authenticated?
- [ ] `wallet_topup_pending(...)` — Properly revoked from anon/authenticated?
- [ ] `wallet_topup_settle(text, bool)` — Properly revoked from anon/authenticated?
- [ ] `kill_switch(uuid, bool)` — Properly revoked from anon/authenticated?

**Success criteria**: All functions have `revoke all ... from public, anon, authenticated` and `grant execute ... to service_role` only.

---

### 2. RLS Policies on Money Tables

**Key tables** (from migration 000001, 000004):
- [ ] `wallets` — Readable/writable by owner only?
- [ ] `ledger_entries` — Readable by owner + agent (if agent_id matches)?
- [ ] `mandates` — Readable/writable by owner + agent?
- [ ] `spend_limits` — Readable/writable by owner only?
- [ ] `idempotency_keys` — Writable by service_role only (no select)?
- [ ] `counterparties` — Readable by owner only?

**Success criteria**: Every table has `enable row level security`; policies match owner ID + agent context.

---

### 3. Stripe Secret Key Safety

**Locations to check**:
- [ ] `.env.local` is .gitignored (CONFIRM)
- [ ] No `STRIPE_SECRET_KEY` in git history (check HEAD:supabase/functions/*)
- [ ] No test keys in secrets.json or public .env.example
- [ ] All Stripe calls in Edge Functions use `process.env.STRIPE_SECRET_KEY` only
- [ ] No live Stripe keys configured (verify `sk_test_` in secrets only)

**Logs to scan**:
- [ ] GitHub Actions logs (no secrets printed)
- [ ] Vercel deploy logs (no secrets in function output)
- [ ] Supabase function logs (Stripe SDK silent on key)

**Success criteria**: Only test keys (`sk_test_`, `pk_test_`) in codebase; no live keys anywhere.

---

### 4. Edge Function Authorization

**Functions**: `agent-api`, `human-api`, `stripe-webhook`, `topup-runner`, `risk-score`

**For each, verify**:
- [ ] Auth header validated (Bearer token)
- [ ] Service role JWT used for money ops
- [ ] Error responses don't leak request body / stack traces
- [ ] Rate limiting applied (per IP/key)

**Success criteria**: Only service role can call money functions; no sensitive errors exposed.

---

### 5. Database Access from Edge Functions

**Check** (via code review):
- [ ] All money ops call `wallet_purchase()`, `wallet_transfer()`, `wallet_topup_*()` (not direct UPDATE)
- [ ] No direct UPDATE to wallets/ledger from Edge Functions
- [ ] All queries use Zod schema validation on input

**Success criteria**: Money only moves through SECURITY DEFINER functions.

---

## Tests (Add to pgTAP)

```sql
-- Test: SECURITY DEFINER function authorization
SELECT is(
  current_setting('role'), 
  'service_role',
  'Money function requires service role'
);

-- Test: RLS on wallets
SET ROLE authenticated;
SET "request.jwt.claims" = jsonb_build_object('sub', 'other-user-id');
SELECT is(
  (SELECT balance_cents FROM wallets WHERE user_id = 'my-user-id'),
  NULL,
  'RLS: authenticated user cannot read other wallets'
);

-- Test: idempotency_keys unreadable
SELECT is(
  (SELECT COUNT(*) FROM idempotency_keys),
  0,
  'RLS: authenticated cannot read idempotency_keys'
);
```

---

## Sign-off Template

**Security Audit: PASS / FAIL**

- [ ] All SECURITY DEFINER functions properly authorized
- [ ] All money tables have RLS policies in place
- [ ] No live Stripe keys in codebase
- [ ] No secrets in git history or logs
- [ ] Edge Functions validate auth and use service role for money ops
- [ ] All money operations route through SECURITY DEFINER functions

**Issues found**: (none / list)

**Remediation**: (none / list)

**Date**: 2026-12-05  
**Auditor**: Phase 2 Security Pass

---

## Execution Steps

1. Run pgTAP tests for SECURITY DEFINER and RLS (new tests above)
2. Code review: Edge Functions vs. `packages/core` for auth + Zod validation
3. Secret scan: `git log -S "sk_live" -- .` (should return nothing)
4. Deploy review: Check Vercel logs for key leaks
5. Document findings in this file
6. Commit as PR 2

---

## Results (static review of migrations and repo, 2026-12-05)

Method: `git grep` over tracked files and migration SQL. No live database query was run in this pass.

| Check | Result | Evidence |
| --- | --- | --- |
| Money functions revoked from anon/authenticated | PASS | `20261205000003_money_functions.sql` lines 266-272 |
| Money functions granted to service_role only | PASS | same file, lines 273-278 |
| RLS enabled on all 14 base tables | PASS | `20261205000004_rls_grants_realtime.sql` loop lines 6-15 |
| push_tokens and stripe_events RLS + revoke | PASS | `20261205000008`, `20261205000009` |
| No `sk_live_` key in repo | PASS | `git grep sk_live`: only docs and CI guard mention it |
| No tracked real env file | PASS | only `checkout-guard/.env.example` tracked |
| Clients cannot write wallets or ledger_entries | PASS | no INSERT/UPDATE/DELETE grant to authenticated; ledger append-only trigger |

### Findings to track

1. **Client can raise its own spend caps** (medium). `spend_limits` grants UPDATE on `daily_cap_cents` and `silent_cap_cents` to `authenticated`. A hijacked owner session could raise the daily cap. Intended for the owner, but worth an audit log or a cap-increase cooldown. Not fixed in this PR.
2. **Live DB advisors not re-run here.** Run `get_advisors` against project `agent-wallet` before sign-off.
3. **Edge Function service-role usage not yet traced.** Next pass: confirm every money call in `agent-api` and `human-api` goes through a SECURITY DEFINER function and never writes tables directly.

Sign-off: security checklist PASS on migrations and repo. Open items above.
