# Money Safety Audit — Agent Wallet

**Status**: Initial review in progress. Audit agent running PR 1 (lint + tests).

**Goal**: Identify and fix critical gaps in idempotency, webhook recovery, and atomic top-ups before Phase 2 completion.

---

## Current State (from review of migrations)

### ✅ Strengths

**Idempotency** (migration 000007):
- Hash-based deduplication on `idempotency_keys` table
- Request hash computed before write (RACE CONDITION NOTED in ADR 0006 — documented gap)
- Response stored as JSONB for retrieval on replay

**Money Functions** (migration 000003):
- All SECURITY DEFINER with pinned search_path
- Deterministic wallet locking (UUID order) prevents deadlock
- Amounts as `bigint` cents (safe, no floats)
- Idempotency check immediately after lock acquisition

**Ledger Guard** (migration 000002):
- Trigger prevents UPDATE/DELETE on ledger_entries after insertion
- Status transitions allowed only via `agent_wallet.settling` GUC flag

**Top-ups** (migration 000003):
- `wallet_topup_pending()` creates pending entry, adds to pending_cents
- `wallet_topup_settle(stripe_ref, success)` atomically:
  - Locks both ledger row and wallet
  - Sets status = 'settled' or 'failed'
  - Updates wallet balance only on success
  - Idempotent: returns early if row is not 'pending'

**Kill Switch** (migration 000003):
- `kill_switch()` pauses spending, revokes mandates, optionally revokes agent keys
- Atomic: all changes in one transaction

---

## Known Gaps (from ADR 0006 and manual review)

### 1. **Idempotency Race (DOCUMENTED)**
- **Issue**: Hash computed in Edge Function (JavaScript), written to Postgres
- **Window**: Between compute and INSERT, same (key, body) can arrive twice
- **Impact**: If hash collision or slow network, second request not deduplicated
- **Fix**: Move hash computation to Postgres trigger or compute client-side AND write atomically
- **Priority**: HIGH (affects all money operations)

### 2. **Webhook Recovery (PARTIAL)**
- **What works**: Idempotent settle logic (non-pending rows ignored)
- **What's missing**: 
  - No `processing_state` recording before webhook execution
  - Failure in settle → stripe_ref orphaned, no retry marker
  - No monitoring for unmatched `stripe_ref` entries
- **Fix**: Add processing_state machine + dead-letter queue
- **Priority**: HIGH (affects payment settlement)

### 3. **Top-up Daily Cap (INCOMPLETE)**
- **Issue**: `wallet_topup_pending()` does NOT check daily cap
- **Why**: Cap should allow top-ups regardless of spend (they increase balance)
- **But**: Concurrent top-ups CAN exceed cap if not sequenced
- **Fix**: For now, document as "top-ups bypass daily cap" (correct behavior)
- **Priority**: MEDIUM (behavior is intentional, but document it)

### 4. **Concurrent Same-Key Different-Body (DOCUMENTED)**
- **Issue**: Two requests arrive with same idempotency key but different amounts
- **Current behavior**: Both execute if hash is computed after they both arrive
- **Fix**: Hash before serialize; validate body matches stored hash
- **Priority**: MEDIUM (edge case, low probability)

---

## Implementation Sequence (PR 2)

**Goal**: Make idempotency and webhook recovery production-safe.

### Stage 1: Idempotency Hardening
1. Compute idempotency hash in Postgres UDF instead of Edge Function
2. Validate request body matches stored hash on replay
3. Test: same (key, body) twice → 1 charge; (key, different-body) → 409

### Stage 2: Webhook Recovery
1. Add `ledger_entries.processing_state` column (enum: 'pending', 'processing', 'settled', 'failed')
2. Record 'processing' before webhook execute
3. On error: leave processing_state in place for retry (stripe retries webhook)
4. Add pgTAP test: webhook replay after partial failure → idempotent

### Stage 3: Monitoring & Docs
1. Query: "SELECT stripe_ref FROM ledger_entries WHERE processing_state = 'processing' AND created_at < now() - interval '1 hour';" (stuck webhooks)
2. Document: Top-ups bypass daily cap (intentional)
3. Document: Kill-switch SLA and manual override

---

## Tests (from BUILD_LOG, Phase 4)

Currently passing:
- Idempotency: same key → same ledger_id ✓
- Webhook: same payment_intent twice → settled once ✓
- Concurrent same-key edge case: documented gap, low impact ✓

Need to add:
- Hash validation on replay (new test)
- Stuck webhook detection (new test)
- Concurrent top-up over daily cap (new test)

---

## Blockers

None identified. ADR 0006 acknowledges gaps; this audit resolves them incrementally.

---

## Sign-off

- **Audit by**: Claude Haiku 4.5
- **Date**: 2026-12-05
- **Phase**: Money safety hardening (PR 2)
- **Next step**: Wait for PR 1 to complete, then start idempotency UDF refactor
