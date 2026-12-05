# Agent API

Base URL: `https://<project-ref>.supabase.co/functions/v1/agent-api`
Auth: `Authorization: Bearer aw_test_<prefix>_<secret>`. Keys are created in the Human API and shown once.

Errors use one shape: `{ "error": { "code": "...", "message": "...", "details": { } } }`.

Money-moving calls (`purchases`, `transfers`) require an `Idempotency-Key` header (a UUID, or 16–64 URL-safe characters). Rate limit: 60 requests/minute per key.

| Method | Path                        | Purpose                                                                          | Success         |
| ------ | --------------------------- | -------------------------------------------------------------------------------- | --------------- |
| GET    | `/v1/balance`               | balance, pending, daily spend, daily cap, kill-switch state                      | 200             |
| GET    | `/v1/offers?intent=&limit=` | ranked offers for an intent, with `withinCapCents` and `redirectSignals`         | 200             |
| POST   | `/v1/mandates`              | create a mandate `{ intentText, maxCents, merchantId?, category?, ttlSeconds? }` | 201             |
| POST   | `/v1/purchases`             | `{ mandateId, offerId }`. Silent: executes. One-tap: queued. Blocked: refused    | 201 / 202 / 403 |
| POST   | `/v1/transfers`             | `{ toHandle, amountCents, memo? }`                                               | 201 / 202 / 403 |
| GET    | `/v1/approvals/:id`         | poll an approval                                                                 | 200             |
| GET    | `/v1/ledger?limit=&cursor=` | own ledger, newest first, cursor-paged                                           | 200             |

## Tier outcomes

- **201** `{ ledgerId, status: "settled", reasons }`: executed silently.
- **202** `{ approvalId, status: "pending", reasons }`: wait for the human. Poll `/v1/approvals/:id`.
- **403** `{ error: { code, message, details: { reasons } } }`: blocked. `code` is the first reason, for example `DAILY_CAP`, `HIGH_RISK`, `KILL_SWITCH`, `OUTSIDE_MANDATE`.
- **409** `IDEMPOTENCY_CONFLICT`: the key was used with a different body.

Limits are enforced by the platform. A `202` means "wait for the human".

## Examples

```bash
K=aw_test_xxxxxx_...
BASE=https://<ref>.supabase.co/functions/v1/agent-api

curl -s $BASE/v1/balance -H "authorization: Bearer $K"

curl -s -X POST $BASE/v1/mandates -H "authorization: Bearer $K" -H 'content-type: application/json' \
  -d '{"intentText":"weekly groceries under 60","maxCents":6000}'

curl -s -X POST $BASE/v1/purchases -H "authorization: Bearer $K" -H 'content-type: application/json' \
  -H "idempotency-key: $(uuidgen)" -d '{"mandateId":"<mandate-id>","offerId":"<offer-id>"}'

curl -s -X POST $BASE/v1/transfers -H "authorization: Bearer $K" -H 'content-type: application/json' \
  -H "idempotency-key: $(uuidgen)" -d '{"toHandle":"maya.r","amountCents":1000,"memo":"lunch"}'
```

The machine-readable contract is in [`openapi.yaml`](openapi.yaml).
