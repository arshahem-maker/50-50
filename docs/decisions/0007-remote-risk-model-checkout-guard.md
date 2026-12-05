# 0007: Remote risk model served by checkout-guard

**Status:** accepted · 2026-12-05

## Context

`risk-score` runs the deterministic rules stub unless `RISK_MODEL_URL` is set (see `docs/risk-contract.md`). The team
built a Python risk model in `checkout-guard/`: a LightGBM fraud model trained on the Sparkov dataset (held-out PR-AUC
0.888), combined with a model of the user's own purchase habits.

## Decision

`checkout-guard/server.py` serves the risk contract at `POST /risk/score`, authenticated with `RISK_MODEL_TOKEN`.
To use it, set `RISK_MODEL_URL` to that endpoint. No TypeScript changes are needed. The existing fail-closed path covers
the service being down or slow.

- The score is the model's calibrated fraud probability (0 to 1), so the existing thresholds apply unchanged
  (0.35 one-tap, 0.80 block).
- The payment-redirect rule from `injection.ts` is reproduced: it still floors the score at 0.85.
- More than 5 actions in 10 minutes floors the score at 0.40 (one-tap).
- `intentText` mixes the user's mandate with the merchant's offer description, so the model never treats it as proof
  that the user asked for an item. The platform's mandate check stays responsible for that.

## Consequences

- Single-user demo: every `userId` is scored against the one purchase history loaded in the service. Per-user histories
  would need the service to read each user's ledger.
- Merchant names and categories for unknown `merchantId`s are inferred from `intentText`. Adding `merchantName` and
  `merchantCategory` to `RiskRequest` would remove the guesswork.
- The service runs outside Supabase (a laptop, a tunnel or a host). It holds no secrets beyond `RISK_MODEL_TOKEN`, and the
  website only sends it the fields in the contract.
