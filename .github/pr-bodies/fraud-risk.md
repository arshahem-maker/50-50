## Summary
One PR for the Fraud & Risk integration, pushed together as requested. Commit history keeps the phases separate.

- **Database:** `risk_checks` with model version, source (remote, stub, fail_closed), latency, decision and probe flag. RLS: own rows, select only. Writes only through `record_risk_check` (service role). pgTAP `05_risk_checks` (17).
- **Recording:** one row per purchase or transfer evaluation, best effort, bounded wait, never changes the outcome.
- **Human API:** `GET /risk/summary`, `GET /risk/checks`, `GET /risk/status`, `POST /risk/probe` (rate-limited, excluded from figures).
- **Core:** pure summary and status functions with tests. Thresholds named.
- **Web:** `/fraud-risk` under a Human sidebar group. Status, decision mix, top reasons, recent checks with filters and paging, probe button. Existing tokens only. No browser call to the model. CSP unchanged.
- **checkout-guard:** `/health`, constant-time token check, CORS closed by default, refuses non-loopback start without a token, Dockerfile, pytest suite, CI job.
- **Docs:** runbook, README, ADR 0010, risk-contract "Recording and audit", BUILD_LOG.

## Discrepancies with the spec
- `user_id` references `public.profiles`, matching the repo, not `auth.users`.
- The shared client reports `fallback`; it is recorded as `fail_closed`. Existing tests unchanged.
- `creditLimitCents` is not returned: the current model has no such field.
- Top-ups do not call the risk model, so produce no checks.
- Probes are recorded with decision `policy`, since they are not user actions.
- Production `RISK_MODEL_URL` and `RISK_MODEL_TOKEN` are not set. The app shows the built-in rules.
- A Phase 0 secret listing printed production secret values into a session transcript. Rotation is recommended.
- Per-phase PRs were superseded by this single PR at your request.

## Not done in this PR
- Screenshots at 1280 px and 390 px.
- Live verification and the human gate. Blocked until the checkout-guard host and secrets exist.
- The fail-closed integration case is covered by unit tests, not end to end.

## Test plan
- [x] lint, typecheck, unit (core 158, web 33), Deno shared (44 + 10 + 9), pgTAP 67 + 17, pytest checkout-guard 8
- [x] generated types current, vendored core in sync, web build, client bundle has none of the secret strings
- [ ] CI integration (`AW_INTEGRATION`) passes with the new audit test

🤖 Generated with [Claude Code](https://claude.com/claude-code)
