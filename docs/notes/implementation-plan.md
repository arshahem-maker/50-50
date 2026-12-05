# Agent Wallet Implementation Plan — Master Execution Audit

**Status**: Phases 0-11 merged. v1.0.0 on Vercel. Deploy workflow fixed and passing.

**Goal**: Execute the master execution prompt audit (8 phases) to identify gaps, prioritize fixes, and ship production-ready flows.

---

## Phase 1: Specification Alignment & Current State

**Checklist**:
- [ ] Verify README vs actual deployed behavior
- [ ] Test live web app: login → overview → marketplace → transfers → settings
- [ ] Test mobile app: structure, sign-in, approval flow
- [ ] Test MCP server: stdio handshake, list tools
- [ ] Confirm Vercel deployment matches main branch commit

**Success Criteria**: 
- Web app accessible without forced sign-in
- Real data shown (not stale €0 placeholders)
- MCP tools callable from Claude

---

## Phase 2: Money Safety & Transaction Integrity

**High-Priority Audit Areas**:

### 2a. Purchase Idempotency
- [ ] Verify `idempotency_keys` table prevents duplicate charges
- [ ] Test: send same purchase request twice → get same `ledger_id`, one Stripe charge
- [ ] Test: same key with different body → `409 IDEMPOTENCY_CONFLICT`

### 2b. Webhook Recovery
- [ ] Verify webhook handler records `processing_state` before execution
- [ ] Test: send same webhook twice → effects applied only once
- [ ] Test: webhook processing failure → retryable state preserved

### 2c. Top-up Atomic Operations
- [ ] Verify `wallet_topup_pending` → `wallet_topup_settle` chain is atomic
- [ ] Test: concurrent top-up requests don't exceed daily cap
- [ ] Test: pending funds not spendable until `settled`

### 2d. Ledger Append-Only Guard
- [ ] Verify trigger prevents UPDATE/DELETE on `ledger_entries` except status transitions
- [ ] Test: attempt to modify amount → rejected

**Success Criteria**:
- Zero duplicate charges from replay scenarios
- Top-ups concurrency-safe
- Ledger immutable except defined transitions

---

## Phase 3: Merchant & Agent Flow Integration

**Current State**: Demo merchants seeded locally; no production integration.

**MVP Scope**: One supported demo merchant (groceries or sandbox) with full order lifecycle:

### 3a. Offer Selection & Mandate
- [ ] Agent sees merchant offers via `/v1/offers?intent=...`
- [ ] User can create mandate for merchant/category
- [ ] Mandate validates: merchant exists, category matched, amount within wallet balance

### 3b. Purchase Execution
- [ ] Agent submits purchase: `mandateId` + `offerId` + idempotency key
- [ ] Server validates: mandate active, offer available, funds reserved
- [ ] Stripe charge via SPT or fallback Payment Intent
- [ ] Ledger entry created: type=purchase, status=pending → settled on webhook

### 3c. Receipt & Status
- [ ] Purchase response includes: `ledgerId`, `stripeId`, status
- [ ] Agent can query status by `ledgerId`
- [ ] Receipt shows: merchant, amount, date, status (settled/pending/failed)

### 3d. Transfer Execution
- [ ] Agent submits transfer: `toHandle` + `amountCents` + idempotency key
- [ ] Server resolves handle → target user; rejects if ambiguous
- [ ] Atomic double-entry: source debit + target credit
- [ ] Ledger entries linked: type=transfer_out/transfer_in

**Success Criteria**:
- Purchase flow: mandate → offer → charge → settled in <5 sec
- Transfer flow: resolve → validate → execute atomically
- Both idempotent and replay-safe

---

## Phase 4: Autonomous Payment Policy

**Current State**: App still shows approval flows; product wants silent + blocked + ambiguous.

**Changes Needed**:

### 4a. Tier Logic (Already in core)
- [ ] Verify `decideTier()` applied in agent-api and human-api
- [ ] Confirm order: paused → blocked; daily cap → blocked; risk ≥ 0.80 → blocked; risk ≥ 0.35 → one_tap; above silent limit → one_tap; else silent
- [ ] Verify silent purchases don't require approval

### 4b. Remove Approval from Routine Flow
- [ ] Agent API purchases: 201 silent, 202 awaiting approval (high-risk only)
- [ ] Agent API transfers: 201 silent (trusted), 202 pending (new counterparty), 403 blocked
- [ ] No "open app to approve" in ordinary agent chat

### 4c. Clear Error Messages
- [ ] Block reason codes → human-readable explanations
- [ ] Agent response format: `{ status, reason, action }` for 403s
- [ ] Ambiguous requests: agent asks for clarification in chat

**Success Criteria**:
- Ordinary purchase completes with 201 (silent) or 202 (approval-needed)
- No "app required for routine transaction" behavior
- Agents receive clear reason codes for 403 blocks

---

## Phase 5: Web Authentication & Live Data

**Current State**: Public site works; real data partially live (Overview balance live from PR #37).

**Missing**:
- [ ] All screens fetch real auth-scoped data: Ledger, Approvals, Agents, Settings
- [ ] Forms actually submit: transfer form, limits form, kill-switch form
- [ ] Sessions persist correctly; logout clear

**Success Criteria**:
- Ledger shows real transactions (paginated)
- Transfers form submits and shows receipt
- Settings limits editable
- Kill-switch responsive and blocks future actions

---

## Phase 6: Mobile Setup & Recovery

**Current State**: Mobile app structure done; sign-in live; tabs placeholders.

**Priority Tabs** (highest to lowest):
1. **Approvals** (live deep-link, haptics)
2. **Overview** (balance + pending, live)
3. **Account** (kill-switch, session)
4. **Ledger** (transaction history)
5. **Transfers** (send money form)

**Success Criteria**:
- Sign-in → push token register → Overview shows balance
- Approval notification → deep-link → decide with haptics
- Kill-switch immediately revokes agent

---

## Phase 7: Risk Model & Checkout Guard Integration

**Current State**: Checkout Guard is a separate Python demo; integration unclear.

**Decision Required**:
- [ ] Is Checkout Guard part of production risk scoring or a learning demo?
- [ ] What's the risk-score service URL and fallback behavior?
- [ ] Does fail-closed (1500ms timeout → one_tap) work correctly?

**Success Criteria**:
- Risk service integration documented
- Fail-closed behavior tested
- No silent allows on risk-service error

---

## Phase 8: Operational Readiness

**Tests**:
- [ ] `pnpm test` — 100% core domain logic
- [ ] `pnpm test:db` — pgTAP money functions
- [ ] `pnpm test:functions` — Edge Function auth, rate limit, risk fail-closed
- [ ] `pnpm test:e2e` — public site, login, purchase, transfer flows

**Documentation**:
- [ ] `docs/BUILD_LOG.md` — updated per PR
- [ ] `docs/SECURITY.md` — webhook recovery, RLS matrix, secrets
- [ ] `docs/OPERATIONS.md` — webhook retry, reconciliation, kill-switch procedures

**Monitoring**:
- [ ] Error tracking (Sentry or logs)
- [ ] Webhook lag monitoring
- [ ] Rate limit visibility

**Success Criteria**:
- All test suites pass
- Docs match actual behavior
- Monitoring visibility into key flows

---

## Implementation Sequence

**PR 1**: Fix ESLint + test suite pass ✓ (audit agent)  
**PR 2**: Money safety hardening (idempotency, webhook recovery, top-up atoms)  
**PR 3**: Complete merchant flow (offer → mandate → purchase → receipt)  
**PR 4**: Transfer and recipient resolution  
**PR 5**: Autonomous tier logic + remove app approval  
**PR 6**: Web screens + real data  
**PR 7**: Mobile tabs implementation  
**PR 8**: Documentation + operational runbooks  

Each PR should be small, atomic, and ship independently with passing tests.

---

## Completion Standard (from master prompt)

✓ Core Claude request works end-to-end with test merchant  
✓ Merchant order, Stripe charge, wallet ledger agree  
✓ Retries/replays cannot duplicate money or orders  
✓ Top-ups pending until settled, concurrency-safe  
✓ Ordinary transactions complete without app approval  
✓ Automated blocks + ambiguous requests clear in chat  
✓ Web + mobile setup accurate  
✓ Security, DB, E2E, accessibility checks pass  
✓ Docs match actual implementation
