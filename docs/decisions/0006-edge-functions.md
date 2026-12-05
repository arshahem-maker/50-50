# ADR 0006 — Edge Functions design (Phase 4)

- **Status:** Accepted
- **Date:** 2026-12-05

## Decisions

1. **Shared domain code is vendored at build time.** The Edge Runtime bundles only files inside `supabase/functions`, so `packages/core/src` is copied to `supabase/functions/_core` by `scripts/sync-core.sh`. `packages/core` is the single source of truth. CI runs the sync and fails on any diff, so the copy cannot drift.
2. **Core imports carry explicit `.ts` extensions**, because Deno does not resolve extensionless imports. `allowImportingTsExtensions` is enabled in the shared tsconfig.
3. **Fail closed on risk errors.** If the remote model errors, returns an invalid body, or exceeds 1500 ms, the score is raised to at least the one-tap threshold and `RISK_SERVICE_UNAVAILABLE` is added. MASTER §2.4 says both "above the silent limit becomes one-tap" and "nothing is silently allowed on error". This reading applies the stricter rule: on error, nothing auto-executes.
4. **Payment-redirect language alone blocks.** The stub weights it at 0.85, above the 0.80 block threshold. This makes a prompt-injection offer blocked on its own, as the demo requires.
5. **Idempotency.** Each money call requires an `Idempotency-Key`. The key is checked after the money function's row locks are taken, so concurrent duplicates cannot both execute. The stored `request_hash` covers the raw JSON body, so any difference returns 409. _Known gap:_ two concurrent requests that reuse a key with different bodies could both pass the pre-check before either writes the hash. Closing this fully needs the hash checked inside the SQL function, planned for a later phase.
6. **Blocked attempts are audited** as ledger rows with `status = 'failed'`, which keeps them out of the daily-spend total.
7. **Approvals re-run the stored action through the money function** when a human approves. Limits, mandate expiry and balance are checked again at that point. The idempotency key `approval-<id>` makes a double tap execute once. _Known gap:_ the `ledger_entries.approval_id` link is not written, because the money functions do not take an approval id. Follow-up: add the parameter in Phase 5.
8. **Rate limit (60/min per agent key) is in memory per isolate.** Isolates do not share memory, so the real ceiling is limit × isolates. Acceptable for v1 abuse control. The upgrade path is a shared counter in Postgres.
9. **Agent keys:** `aw_test_<6>_<43 base64url>` (32 random bytes). Only the SHA-256 hash is stored, compared in constant time. Unknown prefixes still do a dummy compare, so timing does not reveal which prefixes exist.
10. **`verify_jwt = false`** on all three functions, because each authenticates itself (agent key, service role, or user JWT).
11. **Stripe routes return 501** until Phase 5, so the contract is complete now.
12. **Payment adapter seam** (`_shared/payments.ts`). Phase 4 uses the stub; Phase 5 swaps in Stripe per ADR 0003.
