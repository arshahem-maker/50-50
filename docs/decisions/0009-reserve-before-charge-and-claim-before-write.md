# 0009. Reserve money and claim keys before any external or multi-step write

- Status: accepted
- Date: 2026-12-05

## Context

The audit found four ordering problems. Each one could move money without a matching ledger row, or leave a key unusable:

1. Top-ups charged Stripe first, then recorded the pending row. Caps were read in TypeScript, so concurrent top-ups could pass together. A webhook arriving before the row was recorded was silently dropped.
2. One-tap approvals wrote the approval before claiming the idempotency key, so two requests could leave two executable approvals.
3. A purchase whose debit failed was refunded, but the key stayed reusable, so a retry could replay a refunded PaymentIntent.
4. Edge Functions wrote money-adjacent tables directly (blocked attempts, mandates, agent revocation).

## Decision

- **Top-ups reserve, then charge.** `wallet_topup_reserve` checks both caps under the wallet lock and inserts a pending row with no reference. The PaymentIntent is created next. `wallet_topup_attach_ref` records its id. If Stripe fails, `wallet_topup_cancel` releases the reservation.
- **Settle raises on unknown references.** The webhook returns an error, so Stripe retries until the reference is recorded. An already-settled reference is still a no-op.
- **One-tap approvals claim the key first.** The key row is created as `pending` and later holds the approval id. Any failure deletes the claim so the key can be retried.
- **A key with no ledger id is never a replay.** `pending` answers 409 "in progress". `failed` answers 409 "use a new key". The money functions raise `IDEMPOTENCY_CONFLICT` for such rows.
- **A refunded purchase is tombstoned.** Its key gets `failed`, so a retry cannot replay the refunded charge. The Stripe charge is checked against the key before any new charge.
- **Refund failure is not hidden.** The charge stays captured and the key stays usable, so a retry settles it. The original error is still reported.
- **Agent writes move into functions.** `agent_record_blocked`, `agent_create_mandate` and `revoke_agent` replace direct table writes.

## Consequences

- A top-up is recorded before Stripe is called. If the process dies after Stripe succeeds but before the reference is attached, the charge exists with no reference. The webhook retries until a reference is recorded, but there is no automatic reconciliation. That case is logged as `topup.attach_failed` for manual reconciliation.
- A client retry of a top-up that timed out mid-flight can leave a second reservation pending. Stripe deduplicates the PaymentIntent, but the duplicate reservation stays until reconciled.
- The approval path can still leave an approval row with no key row if the process dies between the two writes. A retry then creates a second approval. Both are bounded by the one-approval-per-key rule once the first is decided.
