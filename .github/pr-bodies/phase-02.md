## Summary

Phase 2: the `agent-wallet` Supabase project, schema, RLS, atomic money functions, append-only ledger, seed data, pgTAP tests, a concurrency test, generated types, and typed client factories.

## What changed

- **Remote project** `agent-wallet` (`pvbstfycgvcbktqzrang`, eu-central-1, free plan). Zeta was not modified.
- **Migrations** (`supabase/migrations/`), applied locally and to the remote project:
  - `…000001` extensions (citext, pgcrypto, pg_net, pg_cron) and all 14 tables from MASTER §3.3.
  - `…000002` signup trigger (profile, wallet, top-up policy, spend limits) and the append-only ledger guard.
  - `…000003` money functions: `wallet_transfer`, `wallet_purchase`, `wallet_topup_pending`, `wallet_topup_settle`, `kill_switch`, `daily_spent`.
  - `…000004` RLS on every table, explicit grants, realtime on `ledger_entries` and `approvals`.
  - `…000005` partial indexes for the approval queue and active mandates.
  - `…000006` advisor fixes: pinned `search_path` on `ledger_guard`, covering indexes for 11 foreign keys.
- **Seed** (`supabase/seed.sql`, local only): two demo users with weak local-only passwords, a trusted counterparty link, starting balances, 3 merchants (one verified, one unverified, one demo prompt-injection merchant, marked `is_demo`), and 9 offers with intent tags.
- **pgTAP** (`supabase/tests/`): 27 schema and RLS checks, 28 money checks (transfer, insufficient funds, kill switch, daily cap, idempotency, mandate rules, price check, ledger immutability, top-up lifecycle, kill-switch revocation).
- **Concurrency test** (`supabase/tests/concurrency.sh`): two real sessions. Session A holds the wallet locks for 3 s; session B must wait and then fail with `INSUFFICIENT_FUNDS`. Result: exactly one transfer succeeds, final balance 200.
- **Generated types** (`packages/supabase/src/database.types.ts`) and typed factories: `createBrowserClient`, `createServerClient`, `createMobileClient` (pluggable storage adapter).
- **CI** job `db`: `supabase start`, `db reset`, `test db`, concurrency test, generated-types drift check.
- **ADR 0004** records the database decisions. ADR 0003 stays reserved for Phase 5.

## Bugs found and fixed during testing

- The expiry branch of `wallet_purchase` wrote `expired` and then raised, so the write was rolled back. The write is removed; the raise stays.
- `wallet_purchase` did not check the charged amount against the offer price. A `PRICE_MISMATCH` check was added.
- The daily-cap check runs before the balance check. The insufficient-funds test was adjusted to raise the cap so it tests the balance rule.
- pgTAP plan counts were corrected.

## How it was tested

- `supabase db reset`: all six migrations and the seed apply from zero.
- `supabase test db`: `01_schema_and_rls` 27/27, `02_money` 28/28. Result: PASS.
- `supabase/tests/concurrency.sh`: PASS (exactly one of two competing transfers succeeded).
- Remote advisors after migrations: security has no WARN or ERROR (one intentional INFO); performance FK findings cleared.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm format:check`: all pass.

## Acceptance criteria

- [x] New project `agent-wallet` healthy; Zeta untouched.
- [x] All migrations apply cleanly from zero, locally and remotely.
- [x] Every table has RLS enabled and explicit grants; advisors show no ERRORs.
- [x] All pgTAP tests pass, including the concurrency test.
- [ ] CI `db` job green.

## Follow-ups

- `idempotency_keys` RLS-on with no policy is intentional. Revisit if a client ever needs it.
- The Phase 2 concurrency test runs in CI through `psql` on the `ubuntu-latest` runner.
- Unused-index INFO items will be reviewed after real traffic.

---

🤖 Generated with [Claude Code](https://claude.com/claude-code)
