## Summary

Phase 3: the `@agent-wallet/core` domain package. Money, tier decision, mandate compiler, risk contract with a deterministic rules stub, payment-redirect detection, Zod schemas for the Agent and Human APIs, and typed error codes. Enforces ≥ 95% line coverage.

## What changed

- `money.ts`: `toCents` (accepts `25`, `25,50`, `€25.50`, `1.234,56`), `assertCents`, `formatEUR` (it-IT and en-IE).
- `tiers.ts`: `decideTier` with the MASTER §3.4 order. `THRESHOLDS` constant. Blocking rules return one reason; one-tap reasons are collected.
- `mandates.ts`: `compileMandate`. Explicit amount, then history × 1.10 with caps, then the silent-cap default. Category keywords. TTL 1–3600 s, default 900.
- `risk.ts`: `RiskRequestSchema`, `RiskResponseSchema`, `rulesStubScore` (deterministic, `rules-stub-1`).
- `injection.ts`: `detectPaymentRedirect` (send to, transfer to, IBAN, wire, ignore previous).
- `schemas.ts`: Zod schemas for every Agent API and Human API request, plus the idempotency-key and handle formats.
- `errors.ts`: money, reason and API error codes, with `AgentWalletError` (status mapping and `{ error: { code, message, details } }` serialisation).
- `vitest.config.ts`: coverage thresholds. `pnpm test` runs with coverage.
- ADR 0005 records the rule decisions.

## How it was tested

- `pnpm --filter @agent-wallet/core test`: 7 files, 140 tests, passing.
- Coverage: lines 100%, statements 100%, functions 100%, branches 99.09%. Thresholds 95/95/95/90.
- Table-driven tests cover every tier rule and rule order (blocking, one-tap, combined reasons), mandate edge cases (explicit, history, caps, defaults, TTL bounds, merchant scope), money parsing and formatting (both separators, rejection of bad input, overflow), schema accept and reject cases, and injection positives and negatives.
- `pnpm lint` (`--max-warnings 0`), `pnpm typecheck`, `pnpm format:check`: passing.

## Acceptance criteria

- [x] Coverage threshold enforced and met.
- [x] No runtime dependency other than `zod`.
- [ ] CI green.

## Follow-ups

- Phase 4 writes `docs/risk-contract.md` for the `context` and `recent.count10min` extensions (ADR 0005).

---

🤖 Generated with [Claude Code](https://claude.com/claude-code)
