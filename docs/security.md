# Security

## Threat model (summary)

| Threat                                          | Control                                                                                                                                                              |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An agent spends beyond what the owner allowed   | Spend limits, daily cap and kill switch enforced in Postgres (`wallet_transfer`, `wallet_purchase`) and in the tier rules. Limits are never trusted from the client. |
| A prompt-injected offer or memo redirects money | Payment-redirect detection blocks the purchase (risk stub weight 0.85). Flagged offers show in coral.                                                                |
| A leaked agent key                              | Keys are hashed at rest, can be revoked from the web app, and every key is scoped to one agent. Revocation stops the next call.                                      |
| Double charge on a retry                        | `Idempotency-Key` on every money call. Replay returns the original result; a reused key with a different body is refused (409).                                      |
| A client writes money tables                    | Clients have no insert, update or delete on money tables. Only `SECURITY DEFINER` functions run with the service role.                                               |
| Cross-user reads                                | RLS on every table. Pgtap tests check cross-user reads are denied.                                                                                                   |
| Ledger tampering                                | `ledger_guard` trigger rejects every UPDATE and DELETE except one controlled status transition.                                                                      |
| Risk service outage                             | Fail closed: the score is raised to at least one-tap and `RISK_SERVICE_UNAVAILABLE` is recorded.                                                                     |
| Live payments by mistake                        | Stripe keys must be `sk_test_` or `rk_test_`. Startup refuses any other key. The purchase adapter is test-mode only.                                                 |
| Secrets in the browser                          | Only `NEXT_PUBLIC_*` values are read in the web app. CI builds the app and fails if a server secret appears in the client bundle.                                    |

## Controls

- **RLS:** enabled on all tables in `public`. Explicit grants for `authenticated` only. `idempotency_keys`, `stripe_events` and `push_tokens` (except own rows) are not client-readable.
- **Headers:** CSP restricted to self, Supabase and Stripe origins; HSTS; `X-Frame-Options: DENY`; `nosniff`; strict referrer policy.
- **Webhooks:** signature verified with the endpoint secret; events recorded once by id.
- **Rate limit:** 60 requests per minute per agent key (per isolate; see ADR 0006).
- **Logs:** credential-like fields are redacted by the function logger.

## Fail-closed behaviour

Risk errors, timeouts (1.5 s) and invalid responses score at least `0.35`, so the action becomes one-tap. Nothing auto-executes on error.

## Known gaps

- The same-key race before the request hash is written (ADR 0006, item 5).
- `ledger_entries.approval_id` is not linked yet.
- Per-isolate rate limiting.
- Sentry and PostHog are not connected yet. They are no-ops until their env vars are set.
