# ADR 0005 — Core domain rules (Phase 3)

- **Status:** Accepted
- **Date:** 2026-12-05

## Decisions

1. **Tier evaluation order is the one in MASTER §3.4.** Blocking rules (kill switch, daily cap, outside mandate, risk ≥ 0.80) return at once with a single reason. One-tap rules (elevated risk, new counterparty, unverified merchant, above silent limit) are collected, so a caller sees every reason that applies. Silent is the default.
2. **"Above the silent limit" uses the lower of the two limits when both exist.** An action is one-tap if it exceeds the silent cap, or if it exceeds the counterparty's own silent limit. Each check is independent.
3. **Thresholds are one exported constant** (`THRESHOLDS` in `tiers.ts`). The SQL side enforces money rules, not thresholds, so there is nothing to mirror yet. Revisit if a threshold is ever checked in SQL.
4. **Risk request gets an optional `context` object** (`counterpartyNew`, `merchantVerified`) and an optional `recent.count10min`. The rules stub needs these signals, and the spec's request shape carries none of them. A remote model may ignore them. This is an extension of MASTER §3.5, documented in `risk-contract.md` in Phase 4.
5. **The rules stub is a pure function** with fixed weights. The burst rule uses the optional 10-minute count. Scores are rounded to three decimals and clamped to 1.
6. **Mandate defaults.** An explicit amount in the text wins. Otherwise: last similar purchase × 1.10, capped by 4× the silent cap and by the remaining daily allowance. With no history, the silent cap is the limit, also capped by the remaining daily allowance. TTL default 900 s, maximum 3600 s.
7. **Money parsing.** The last separator in the input is the decimal point when both `.` and `,` appear. More than two decimals is rejected, not rounded.
8. **Formatting uses `Intl.NumberFormat`.** Italian style leaves four-digit amounts ungrouped (`1234,56 €`). That is correct output, and the tests encode it.
9. **Coverage gate.** `packages/core` enforces lines/functions/statements ≥ 95% and branches ≥ 90% on every `pnpm test` run. Result: 100% lines, 99.1% branches.
10. **The only runtime dependency is `zod`** (MASTER §3.x "no runtime dependency other than zod").
