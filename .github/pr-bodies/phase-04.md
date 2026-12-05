## Summary

Phase 4: the three Edge Functions. `risk-score`, `agent-api` (all Agent API routes) and `human-api` (policy, agents, approvals, kill switch; Stripe routes return 501). Deployed to `agent-wallet`.

## What changed

- **`agent-api`:** key auth (prefix lookup, constant-time hash compare, revocation checks), `GET /v1/balance`, `GET /v1/offers`, `POST /v1/mandates`, `POST /v1/purchases`, `POST /v1/transfers`, `GET /v1/approvals/:id`, `GET /v1/ledger`. Money calls require `Idempotency-Key`. Silent calls execute through `wallet_purchase`/`wallet_transfer`. One-tap calls queue an approval (202). Blocked calls return 403 with reasons and are audited.
- **`human-api`:** `PUT /policy`, `POST /agents` (key shown once), `POST /agents/:id/revoke`, `POST /approvals/:id/decide` (re-runs the money function with `approval-<id>` as its idempotency key), `POST /kill-switch`. Stripe routes return 501.
- **`risk-score`:** internal endpoint (service role). Agent API and Human API call `scoreRisk()` directly.
- **Risk client:** remote model with a 1500 ms timeout, or the rules stub. **Fail closed** on error: score ≥ 0.35 and `RISK_SERVICE_UNAVAILABLE`.
- **Shared modules:** auth, idempotency (stable request hash), rate limit (60/min per key, per isolate), offer ranking, logger with redaction, JSON/error helpers, payment-adapter seam (stub).
- **Migration `…000007`:** `idempotency_keys.request_hash`.
- **Vendored core:** `pnpm sync:core` copies `packages/core/src` into `supabase/functions/_core`. CI fails on drift.
- **Core changes:** `.ts` import extensions for Deno. Payment-redirect weight raised to 0.85, so injection offers block on their own.
- **Docs:** `docs/agent-api.md`, `docs/openapi.yaml` (13 paths), `docs/risk-contract.md`, ADR 0006.
- **CI:** job `functions` (sync check, serve, unit, integration).

## Bugs found and fixed while testing

- Edge Runtime cannot import outside `supabase/functions`. Fixed by vendoring core (see ADR 0006).
- Extensionless imports in core fail under Deno. Fixed with `.ts` imports.
- Zod validation errors surfaced as 500. Now 400 `VALIDATION_FAILED` with issues.
- Idempotency hashed the parsed body, so Zod-stripped fields were ignored and a changed body replayed. Now hashes the raw body.
- The injection demo offer was not blocked. Stub weight raised, so it blocks.

## How it was tested

- `deno test` (unit): 21 passed. Includes a real 1.5 s timeout test against a hanging server.
- Local integration (fresh `db reset`): all checks pass. Purchase 201, replay 200, conflict 409, injection 403 `HIGH_RISK`, trusted transfer 201, transfer above cap 202 then approved 200, kill switch 403, unauthenticated 401, Stripe route 501.
- pgTAP: 27 + 28 still pass after migration 7.
- Remote: `agent-api` deployed; `GET /v1/balance` 200 with a test key; revoked key 401; test key revoked afterwards.

## Acceptance criteria

- [x] All endpoints in MASTER §3.6 and §3.7 (non-Stripe) implemented and match `docs/openapi.yaml`.
- [x] Fail-closed proven by a test that points the risk model at a hanging server.
- [x] Functions deployed remotely; `GET /v1/balance` with a test key returns 200.
- [ ] CI green (job `functions`).

## Follow-ups

- Close the same-key race by checking the hash inside the SQL function (ADR 0006, item 5).
- Write `approval_id` on the ledger row (add the parameter in Phase 5).
- Seed the remote demo catalogue, or leave the marketplace empty until Phase 7.
- Delete the throwaway owner `smoke-test@agentwallet.test` from the remote project.

---

🤖 Generated with [Claude Code](https://claude.com/claude-code)
