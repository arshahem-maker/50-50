# Risk contract

The risk model **advises**; the platform **enforces**. Every purchase and transfer is scored before the tier rules run.

## Modes

- **Rules stub** (default, `modelVersion: "rules-stub-1"`): used when `RISK_MODEL_URL` is not set.
- **Remote model:** set `RISK_MODEL_URL` and `RISK_MODEL_TOKEN` (Supabase secrets). The platform POSTs the request below with `Authorization: Bearer <RISK_MODEL_TOKEN>` and a **1500 ms timeout**.
- **Fail closed:** on error, timeout, non-2xx, or an invalid body, the score is raised to at least `0.35` and `RISK_SERVICE_UNAVAILABLE` is added. Nothing auto-executes on error.

## Request (`RiskRequest`)

```json
{
  "userId": "11111111-1111-4111-8111-111111111111",
  "agentId": "ab000000-0000-4000-8000-000000000001",
  "action": "purchase",
  "amountCents": 4290,
  "currency": "EUR",
  "merchantId": "aaaaaaa1-0000-4000-8000-000000000001",
  "counterpartyUserId": null,
  "intentText": "weekly groceries under 60 Weekly grocery basket",
  "recent": { "count24h": 2, "sum24hCents": 5100, "avgTicketCents": 2550, "count10min": 0 },
  "context": { "merchantVerified": true, "counterpartyNew": false }
}
```

`action` is `purchase`, `transfer` or `topup`. `counterpartyUserId`, `merchantId`, `context` and `recent.count10min` are optional.

## Response (`RiskResponse`)

```json
{
  "score": 0.1,
  "reasons": ["AMOUNT_ABOVE_AVERAGE"],
  "creditLimitCents": 0,
  "modelVersion": "your-model-1.2"
}
```

- `score`: a number from 0 to 1.
- `reasons`: strings, at most 20, each at most 64 characters. Use the shared reason codes where they apply.
- `creditLimitCents`: optional, non-negative integer.
- `modelVersion`: required string.

Responses that fail this schema are treated as errors (fail closed).

## Thresholds (in `packages/core/src/tiers.ts`)

| Score      | Effect                    |
| ---------- | ------------------------- |
| ≥ 0.80     | blocked (`HIGH_RISK`)     |
| ≥ 0.35     | one-tap (`ELEVATED_RISK`) |
| below 0.35 | no effect on its own      |

## Stub weights (for reference)

| Signal                              | Weight | Reason                    |
| ----------------------------------- | ------ | ------------------------- |
| amount > 3× average ticket          | +0.25  | `AMOUNT_ABOVE_AVERAGE`    |
| amount > 1.5× average ticket        | +0.10  | `AMOUNT_ABOVE_AVERAGE`    |
| new counterparty                    | +0.20  | `NEW_COUNTERPARTY`        |
| unverified merchant (purchase)      | +0.15  | `UNVERIFIED_MERCHANT`     |
| more than 5 actions in 10 min       | +0.30  | `BURST_ACTIVITY`          |
| payment-redirect language in intent | +0.85  | `PAYMENT_REDIRECT_INTENT` |

Scores are clamped to 1 and rounded to three decimals.

## Implementing a model

1. Accept the request above with `POST` and the bearer token.
2. Respond within 1.5 s. Respond with the response shape above.
3. Return a stable `modelVersion` so decisions can be audited.
4. Your model may ignore the optional `context` and `recent.count10min` fields.

## Recording and audit

Every real risk evaluation that precedes a tier decision (purchase and transfer paths in `agent-api`) writes one
row to `public.risk_checks`, through the service-role function `record_risk_check`. Recording is best effort:
a failure is logged and never changes the payment outcome.

Stored per check: action, amount, merchant or counterparty, score, reason codes, model version, source
(`remote`, `stub`, `fail_closed`), latency, tier decision, and the probe flag. The internal `fallback` source is
recorded as `fail_closed`. Links to the ledger entry or approval are not yet set on the audit row.

Clients read only their own rows, through `GET /risk/summary`, `GET /risk/checks` and `GET /risk/status` on the
Human API. The browser never calls the model service.

Probes (`POST /risk/probe`) score a fixed synthetic request, are recorded with `is_probe = true`, are excluded from
every summary and list, and are limited to one per 30 seconds per user. They do not influence any tier, approval
or ledger entry. The contract itself is unchanged.
