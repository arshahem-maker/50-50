# ADR 0004 — Database design (Phase 2)

- **Status:** Accepted
- **Date:** 2026-12-05
- **Note:** ADR 0003 is reserved for the purchase payment path (Phase 5).

## Decisions

1. **Single Supabase project `agent-wallet`** (ref `pvbstfycgvcbktqzrang`, eu-central-1, free plan). Zeta is untouched.
2. **Money only moves through `SECURITY DEFINER` functions** (`wallet_transfer`, `wallet_purchase`, `wallet_topup_pending`, `wallet_topup_settle`, `kill_switch`). They are executable by `service_role` only. Each one pins `search_path = public` and locks the rows it touches.
3. **Deadlock avoidance:** `wallet_transfer` locks both wallets in ascending uuid order.
4. **Idempotency is checked after the locks are taken.** Checking before locking would let two concurrent calls with the same key both pass the check. The concurrency test (`supabase/tests/concurrency.sh`) confirms that two competing transfers cannot both succeed.
5. **Ledger is append-only.** The `ledger_guard` trigger rejects every UPDATE and every DELETE. The only exception is a `pending → settled|failed` status change made inside `wallet_topup_settle`, which sets a transaction-local setting (`agent_wallet.settling`) and changes no other column.
6. **Daily spend window is the Europe/Rome calendar day**, computed as `date_trunc('day', now() at time zone 'Europe/Rome')`.
7. **Pending top-ups are not spendable.** They sit in `wallets.pending_cents` until the webhook settles them.
8. **RLS on every table.** Clients get read-only access to their own rows, plus narrowly granted columns (owner can change own spend caps and top-up plan, never `paused`). `idempotency_keys` has RLS on and no policy and no grant, so only the service role can read it. Merchants and offers are readable by any authenticated user.
9. **Explicit grants** on every table, per the requirement for projects created after 30 May 2026.
10. **Handles** are `citext` with the regex `^[a-z0-9._-]{3,30}$` as a check constraint.

## Advisor results (remote, after fixes)

- Security: no WARN or ERROR. One INFO: `idempotency_keys` has RLS with no policy. This is intentional (decision 8).
- Performance: foreign-key indexes added in migration `20261205000006`. Unused-index INFO notes are expected on a fresh project and will be reviewed once there is traffic.

## Consequences

- A purchase whose mandate has expired raises `MANDATE_EXPIRED` and writes nothing. Expiry is reported to the caller, not persisted by the money function.
- `kill_switch` does not reactivate anything; resuming requires a deliberate update by the owner or a human-api route (Phase 4).
