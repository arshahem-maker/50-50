# 0007. Bind idempotency replays to the request body inside the money function

- Status: accepted
- Date: 2026-12-05

## Context

ADR 0006 recorded a race: the Edge Function wrote the request hash after the money function had
committed. Two requests with the same Idempotency-Key and different bodies could both execute, and a
NULL hash matched any body. The human transfer path had no body hash at all. Audit finding F1 (high).

## Decision

- `wallet_purchase` and `wallet_transfer` take a trailing `p_request_hash` (default null).
- Inside the wallet lock, a reused key whose stored hash differs raises `IDEMPOTENCY_CONFLICT`
  before any money moves. The hash is stored in the same transaction as the ledger write.
- A null hash skips the comparison. Approval-scoped keys (`approval-<id>`) use that path, because the
  server generates each key and binds it to one action.
- Purchases charge Stripe before the RPC, so a conflict must never trigger a refund. Identical charge
  parameters return the same Stripe charge, so a refund on conflict would refund the legitimate purchase.

## Consequences

- Old two-argument-tail overloads are dropped; the new signatures default the hash, so existing
  callers still resolve.
- Keys stored before this migration have a NULL hash and replay as before. Their window is closed.
- Keys are not yet scoped per agent in the RPC. `agent-api` still checks `agent_id` before the RPC.
- Not covered by an automated test yet: concurrent same-key requests against a live stack.
