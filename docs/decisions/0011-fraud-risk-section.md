# 0011. Fraud & Risk section: per-check audit, Edge Function recording, Supabase reads

- Status: accepted (live verification pending the human gate; see docs/reports/fraud-risk-integration.md)
- Date: 2026-12-05

## Context

The risk model returns a score and reason codes for every purchase and transfer. Before this work, the database kept
only the final score and reasons on approvals and ledger rows. It did not keep the model version, the source
(remote, rules stub, or fail-closed), or the latency, so the app could not show risk activity honestly.

## Decision

- Edge Functions record one `risk_checks` row per evaluation through the service-role function `record_risk_check`.
  Recording is best effort, bounded by a short wait, and never changes the payment outcome.
- The browser reads only its own rows, through RLS on the server Supabase client and through the Human API. It never
  calls the risk model, so the CSP stays unchanged.
- Summaries, the service status and the probe live in pure functions in `@agent-wallet/core`, so the API and the page
  compute them one way and both are unit-testable.
- Probes are recorded with `is_probe = true`, excluded from every figure, rate-limited to one per 30 s per user, and
  do not influence any tier, approval or ledger entry. They are recorded with decision `policy`, because they are not
  a user action.
- Enforcement is unchanged: `decideTier` and its thresholds (0.35, 0.80) are not modified.

## Consequences

- Risk activity is visible per user and per source, with latency and fail-closed events, using only existing design tokens.
- The status is inferred from recent evidence (remote checks in the last 24 h). The browser cannot see whether
  `RISK_MODEL_URL` is set, so with no recent checks the page reports the built-in rules, which is the honest default.
- Links from a check to its ledger entry or approval are not set. The check is written before the tier decision
  completes, and linking would need a second write on each path.
- Top-ups do not call the risk model today, so they produce no checks.
- The `*_FOR_USER` reasons describe the demo history the model was trained on, not each user's own history.
