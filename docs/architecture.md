# Architecture

## System context

```mermaid
flowchart LR
  Owner((Owner)) --> Web[Web app<br/>Next.js on Vercel]
  Owner --> Mobile[Mobile app<br/>Expo]
  Agent[AI agent] --> MCP[MCP server]
  Agent --> API[Agent API<br/>Edge Function]
  MCP --> API
  Web --> HAPI[Human API<br/>Edge Function]
  Mobile --> HAPI
  API --> DB[(Postgres<br/>RLS, money functions,<br/>append-only ledger)]
  HAPI --> DB
  API --> RISK[risk-score]
  API --> Stripe[Stripe test mode]
  HAPI --> Stripe
  Stripe --> WH[stripe-webhook] --> DB
  Cron[pg_cron every 15 min] --> TR[topup-runner] --> Stripe
```

## Purchase flow

```mermaid
sequenceDiagram
  participant A as Agent
  participant API as agent-api
  participant R as risk-score
  participant S as Stripe
  participant DB as Postgres
  A->>API: POST /v1/purchases (Idempotency-Key)
  API->>DB: mandate, offer, spend, limits
  API->>R: score (1.5 s timeout, fail closed)
  R-->>API: score, reasons
  alt blocked
    API-->>A: 403 with reasons (audit row, failed)
  else one-tap
    API->>DB: approvals row, push to owner
    API-->>A: 202 awaiting approval
  else silent
    API->>S: charge (SPT, fallback PaymentIntent)
    API->>DB: wallet_purchase (debit, ledger, idempotency)
    alt debit fails
      API->>S: refund
    end
    API-->>A: 201 settled
  end
```

## Tier decision

```mermaid
flowchart TD
  A[Action] --> P{Kill switch?}
  P -- yes --> B1[blocked: KILL_SWITCH]
  P -- no --> C{Daily cap exceeded?}
  C -- yes --> B2[blocked: DAILY_CAP]
  C -- no --> M{Purchase outside mandate?}
  M -- yes --> B3[blocked: OUTSIDE_MANDATE]
  M -- no --> R{Risk ≥ 0.80?}
  R -- yes --> B4[blocked: HIGH_RISK]
  R -- no --> O{Any one-tap rule?<br/>elevated risk, new counterparty,<br/>unverified merchant, above limit}
  O -- yes --> OT[one_tap: owner approves]
  O -- no --> S[silent: executes]
```

## Data

- Money only moves through `SECURITY DEFINER` functions (service role). Clients have read-only RLS access to their own rows.
- The ledger is append-only. The only mutation is a `pending → settled|failed` transition for top-ups.
- Top-ups are SEPA PaymentIntents: pending until the webhook settles them, and not spendable until then.

## Where the code lives

| Area                     | Path                                                                     |
| ------------------------ | ------------------------------------------------------------------------ |
| Domain rules and schemas | `packages/core` (vendored into `supabase/functions/_core` at build time) |
| Database                 | `supabase/migrations`, `supabase/tests`                                  |
| Edge Functions           | `supabase/functions`                                                     |
| Web                      | `apps/web`                                                               |
| Mobile                   | `apps/mobile`                                                            |
| MCP server               | `apps/mcp`                                                               |
| Design tokens            | `packages/tokens`                                                        |
