# Fraud & Risk integration: final report

Status: **built and merged. Live wiring is pending the human gate** (checkout-guard host and secrets).

## What shipped

| Area | Change | Where |
| --- | --- | --- |
| Database | `risk_checks` table: model version, source, latency, decision, probe flag. RLS: own rows, select only. Writes only via `record_risk_check` (service role). | `20261205000013_risk_checks.sql`, pgTAP `05` |
| Recording | One row per purchase and transfer evaluation. Best effort, short bounded wait, never changes the outcome. | `_shared/risk-record.ts`, `agent-api` |
| Human API | `GET /risk/summary`, `GET /risk/checks`, `GET /risk/status`, `POST /risk/probe` (1 per 30 s, excluded from figures). | `_shared/risk-api.ts`, `human-api` |
| Core | Summary and service-status functions, thresholds named, unit tests. | `packages/core/src/fraud-risk.ts` |
| Web | `/fraud-risk` in a Human sidebar group: status, decision mix, top reasons, recent checks with filters and paging, probe button, how-it-works. | `apps/web/src/app/(app)/fraud-risk/` |
| checkout-guard | `/health`; constant-time token check; CORS closed by default; refuses non-loopback start without a token; Dockerfile; pytest suite; CI job. | `checkout-guard/` |
| Contract | Conformance tests for the response validator (valid, score > 1, missing modelVersion, 21 reasons, non-JSON). | `_shared/risk-contract.test.ts` |
| Docs | Runbook, README sections, ADR 0011, risk-contract "Recording and audit". | `docs/` |

PR: #48, squash-merged as `00f450a`. Earlier phase commits are in the PR history.

## Verified

- Lint, typecheck, unit (core 158, web 37), Deno (`_shared` 44 + 10 + 9 new), pgTAP 67 + 17 + 17 across the full chain, pytest checkout-guard 8.
- CI on the final head: all required jobs green, including `db` (pgTAP, concurrency, generated types) and `functions`.
- Web build succeeds. Client bundle contains none of: `RISK_MODEL_TOKEN`, `RISK_MODEL_URL`, `service_role`, `sk_test_`, `whsec_`, `TOPUP_RUNNER_SECRET`, `checkout-guard`.
- Live (production project `pvbstfycgvcbktqzrang`, after merge): `risk_checks` exists with RLS on and no rows yet; `record_risk_check` is executable by `service_role` and not by `authenticated`; unauthenticated `GET /risk/status` and `POST /risk/probe` return 401. Migrations and Edge Functions deployed by `deploy-supabase`.

## Not verified

- Live scoring through the remote model: no host and no secrets yet. The fail-closed path is covered by unit tests only.
- The `AW_INTEGRATION` audit test ran in CI only if it was enabled there. It needs confirmation in the CI log.
- Screenshots at 1280 px and 390 px were not taken, so no visual sign-off.
- Keyboard walkthrough and axe on `/fraud-risk`: the Playwright spec is written but was not run against a live server in this session.
- Before/after fail-closed test on the live service. Requires the host.

## Discrepancies with the spec

1. `user_id` references `public.profiles(id)`, matching the repo, not `auth.users`.
2. The shared client returns `fallback`; the recorder maps it to `fail_closed`. Existing tests are unchanged.
3. `creditLimitCents` is not returned: the model has no such field, so it was not invented.
4. Top-ups do not call the risk model, so they produce no checks.
5. Probes are recorded with decision `policy`, since they are not user actions.
6. Migration and ADR numbers collided with main's PR #46. Renumbered to `…000013` and ADR `0011`.
7. Main's PR #46 uses a per-user threshold in `packages/core/src/tiers.ts`, which changes the enforcement path. This work did not change `decideTier` or its thresholds, but that change is on main and should be reviewed against the rule "do not change tier logic".
8. Per-phase PRs were superseded by one PR at your request.
9. The model's `*_FOR_USER` reasons describe the demo history it was trained on, not each user's own history. Stated in the How it works card.
10. `main` did not have its generated types regenerated after #46. Fixed in this PR.

## Open risks

- Free-tier hosting cold starts can exceed the 1500 ms timeout and cause fail-closed events. Use an always-on instance (runbook).
- The model is an advisor. Tier rules remain the enforcement.
- Clients can still raise their own spend caps (a known medium finding, unchanged).
- Keys stored before the owner-scoped change are unscoped (from the earlier audit fix).
- A Phase 0 command listed production secret values into a session transcript. Rotate the listed secrets: `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `TOPUP_RUNNER_SECRET`, `SUPABASE_SECRET_KEYS`, `SUPABASE_JWKS`.

## Secret state

- `RISK_MODEL_URL`: **not set** on production. The app scores with the built-in rules and says so.
- `RISK_MODEL_TOKEN`: **not set** on production.

## Human gate (what is left for you)

1. Deploy the checkout-guard image to an always-on host and note its public HTTPS URL.
2. Generate a token (`openssl rand -hex 32`) and set `RISK_MODEL_TOKEN` on that host.
3. Set Supabase secrets `RISK_MODEL_URL` (the `/risk/score` URL) and `RISK_MODEL_TOKEN` (the same token) for project `pvbstfycgvcbktqzrang`, then confirm.

When you confirm, the live verification (health, 401/200 checks, normal and payment-redirect purchases, fail-closed and recovery) can run.
