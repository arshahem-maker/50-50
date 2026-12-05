# ADR 0003 — Purchase payment path (Phase 5)

- **Status:** Accepted
- **Date:** 2026-12-05

## Decision

Purchases are charged on Stripe **before** the wallet is debited, in `executePurchase`:

1. **Shared Payment Token (SPT), first.** A granted token is minted with the test helper (`usage_limits`: EUR, `max_amount` = the purchase amount, 15-minute expiry). A PaymentIntent is confirmed with `shared_payment_granted_token`, and `metadata.mandate_id` is set.
2. **Fallback.** If the SPT feature is reported as not enabled for the account, a standard test PaymentIntent is created with `pm_card_visa` and the same metadata.
3. **Compensation.** If the wallet debit fails after a successful charge, the charge is refunded.

**Path used on this account:** SPT. A live test confirmed `status: succeeded` with a granted token on 2026-12-05. The fallback is implemented and unit-tested, but was not needed.

## Guards

- The adapter only runs with a `sk_test_` or `rk_test_` key. Live keys are refused at startup.
- The charge amount is the offer price, which is the mandate-checked amount. The charge never exceeds the mandate.
- The path taken is recorded in the response (`paymentPath`). The ledger keeps the Stripe reference in `stripe_ref`.

## Key type

The Stripe key in use is a **restricted** test key (`rk_test_…`, "Full access except sensitive operations"), not a secret `sk_test_…` key. The restriction blocks money-out operations (payouts, transfers). Permissions cannot be edited after creation, so a new key is needed to change them.

## Consequences

- Webhook events are idempotent by event id (`stripe_events`), so replays are no-ops.
- Top-ups are SEPA PaymentIntents, recorded as pending and settled by webhook. Pending money is not spendable.
