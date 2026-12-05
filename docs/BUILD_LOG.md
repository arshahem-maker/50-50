# Build log

One entry per phase. Newest entries go at the bottom.

## Phase 00 — Preflight and repository baseline

- **Date:** 2026-12-05
- **Branch:** `phase/00-preflight`
- **PR:** [#2](https://github.com/arshahem-maker/50-50/pull/2), squash-merged
- **Design PR #1** (`design/v1`) merged as squash commit; `design/v1/index.html` is on `main`.
- **Supabase:** `Zeta` (`vsufuxdfbspvqfdfmcpz`, us-west-2, `ACTIVE_HEALTHY`) confirmed present and **not touched**. Org `arshahem-maker's Org` is on the `free` plan (2 active projects max), so one more project (`agent-wallet`) is allowed.
- **Vercel:** MCP authenticated as `arshahem-maker`, team `arshahem-maker` (`team_okhEG8VwJpgHOMBYACzZGzsi`), hobby plan.
- **Expo:** `npx expo whoami` → `arsh065` (logged in).
- **Versions:** see `docs/decisions/0001-stack-and-versions.md`.

### Missing prerequisites (blocking later phases, not this one)

| Item                                          | Needed in                          | Status        |
| --------------------------------------------- | ---------------------------------- | ------------- |
| Docker Desktop running (`docker info`)        | Phase 2 (local Supabase, DB tests) | Not running   |
| Deno 2 (`deno --version`)                     | Phase 4 (Edge Function tests)      | Not installed |
| Stripe **test** keys (`sk_test_`, `pk_test_`) | Phase 5                            | Not provided  |
| Optional: Sentry, PostHog accounts            | Phase 10                           | Not checked   |

### Skipped / deferred

- None in Phase 0 itself.

## Phase 01 — Monorepo scaffold, README, CI

- **Date:** 2026-12-05
- **PR:** [#3](https://github.com/arshahem-maker/50-50/pull/3), squash-merged. Branch protection on `main` requires `lint`, `typecheck` and `unit`.
- **Decisions:** ADR 0002. TypeScript pinned to 5.9.3 because `typescript-eslint` does not yet accept TypeScript 7. `eslint-plugin-react` removed until Phase 6.
- **Skipped / deferred:** `react/jsx-key` rule (needs the web app). `pnpm build` is a no-op until apps exist.

## Phase 02 — Supabase project, schema, RLS, money functions, DB tests

- **Date:** 2026-12-05
- **Branch:** `phase/02-database`
- **Project:** `agent-wallet`, ref `pvbstfycgvcbktqzrang`, eu-central-1, free plan, `ACTIVE_HEALTHY`. Zeta untouched.
- **Migrations:** six files, applied locally (`db reset`) and remotely (MCP `apply_migration`, same SQL).
- **Tests:** pgTAP 27 + 28 passing; concurrency test passing.
- **Advisors (remote):** no WARN or ERROR in security; FK index INFO cleared; one intentional INFO (`idempotency_keys` RLS without policy).
- **Decisions:** ADR 0004.
- **Deferred:** Stripe-specific top-up behaviour (Phase 5). Remote seed is not applied (demo data is local only).

## Phase 03 — Core domain package

- **Date:** 2026-12-05
- **Branch:** `phase/03-core`
- **Contents:** money, schemas, tiers, mandates, risk contract and stub, injection detection, typed errors.
- **Tests:** 140 passing. Coverage 100% lines, 99.1% branches. Threshold enforced in `pnpm test`.
- **Decisions:** ADR 0005.
- **Deferred:** the remote risk contract is documented in Phase 4 (`docs/risk-contract.md`).

## Phase 04 — Edge Functions: risk, agent API, human API (no Stripe)

- **Date:** 2026-12-05
- **Branch:** `phase/04-functions`
- **Deployed (remote):** `agent-api`, `human-api`, `risk-score` to `agent-wallet`. Migration `…000007` (idempotency request hash) applied.
- **Remote smoke test:** `GET /v1/balance` with a test agent key returned 200. Unauthenticated and revoked keys returned 401. The smoke key is revoked. The throwaway owner `smoke-test@agentwallet.test` remains on the remote project and should be deleted.
- **Tests:** 21 Deno unit tests (auth, idempotency, rate limit, offers, risk fail-closed with a hanging server). Integration tests cover silent purchase, replay, 409 conflict, injection block, trusted transfer, approval-gated transfer, kill switch, and unauthenticated calls.
- **Decisions:** ADR 0006. Core is vendored into `supabase/functions/_core` by `pnpm sync:core`. CI fails on drift.
- **Gaps (documented in ADR 0006):** concurrent same-key/different-body race before hash is written; `ledger_entries.approval_id` not linked yet; rate limit is per isolate.
- **Deferred:** remote marketplace has no offers, because the demo catalogue is seeded locally only. Stripe routes return 501 until Phase 5.
- **Housekeeping:** PR #10 consolidated the stale Dependabot PRs (#4, #5, #7). TypeScript 7 is blocked in Dependabot until typescript-eslint supports it.

## Phase 05 — Stripe integration (test mode)

- **Date:** 2026-12-05
- **Branch:** `phase/05-stripe`
- **Stripe account:** sandbox (test mode) on account `Zeta`. Restricted test key `rk_test_…` created with "Full access except sensitive operations". Publishable key `pk_test_…`.
- **Secrets:** `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `TOPUP_RUNNER_SECRET` set on `agent-wallet`. Values are in the git-ignored `.env.local` only.
- **Webhook endpoint:** `we_1UjGcGBYoRGVO0DfWrucc2KU` → `https://pvbstfycgvcbktqzrang.supabase.co/functions/v1/stripe-webhook` (setup_intent.succeeded, payment_intent.succeeded, payment_intent.payment_failed, mandate.updated).
- **Purchase path:** SPT, verified live (ADR 0003).
- **Tests:** 35 Deno unit tests, including the SPT/fallback decision, live-key refusal and webhook signatures. Integration suite passes against the local stack with real test-mode charges.
- **Deferred:** the SEPA onboarding (`setup-intent` / `confirm-funding`) needs a browser flow in the web app (Phase 7). The API route is live. The scheduled top-up cron job is set up on the remote project in the deploy step.

## Phase 06 — Web app foundation

- **Date:** 2026-12-05
- **Branch:** `phase/06-web-foundation`
- **Contents:** Next.js 16.5 app in `apps/web` (App Router, `src/`), Tailwind v4 theme from the design tokens, Space Grotesk and JetBrains Mono via `next/font`, UI components (Button, Card, Pill, Stat, Meter, Icon), sidebar shell (wraps below 900px), `/login` placeholder, auth middleware, placeholder Overview.
- **Tests:** 8 passing (Vitest + Testing Library, jsdom). `pnpm --filter @agent-wallet/web build` succeeds.
- **Deferred to Phase 7:** the data layer, the rest of the components, real auth actions, onboarding redirect, the realtime feeds.

## Phase 07 — Web app pages (part 1)

- **Date:** 2026-12-05
- **Branch:** `phase/07-web-pages`
- **Done:** Ledger (filters, cursor paging, responsive table), Approvals (live countdown, approve/decline via Human API), Agents (create with one-time key, revoke), Settings (limits, kill switch with native dialog), Onboarding (SEPA setup intent, confirm funding, plan steps), Overview shell.
- **Tests:** 13 passing across UI, approval card and euro input. Web build passes with all routes.
- **Still open for Phase 7:** Stripe Payment Element in onboarding, Realtime on Overview/Ledger/Approvals, Transfers and Marketplace pages, Playwright E2E with PAYMENTS_MODE guard, axe checks, Lighthouse scores.

## Phase 08 — Push backend (part 1)

- **Date:** 2026-12-05
- **Branch:** `phase/08-push-backend`
- **Done:** `push_tokens` table with RLS (owner-only), Expo push delivery with DeviceNotRegistered cleanup, pushes on every new approval (purchase and transfer). Push is best-effort and never fails the approval.
- **Still open for Phase 8:** the Expo app itself, the approval deep link screen, haptics, EAS config, and the jest-expo test suite.

## Phase 08 — Expo app (part 2)

- **Date:** 2026-12-05
- **Branch:** `phase/08b-mobile`
- **Done:** Expo SDK 58 app (`apps/mobile`): Expo Router with root stack and five-tab bar, approval detail screen wired to the Human API with haptics, push token registration, `agentwallet://approvals/<id>` deep-link parsing, secure-store session, EAS profiles (development, preview, production).
- **Tests:** 4 jest-expo tests (Human API client, deep links). Typecheck clean.
- **Still open:** Overview, Transfers, Market, Ledger and Account tab screens; the sign-in flow; `expo-doctor` and `expo export` checks against a simulator; a dev build on a device.

## Phase 09 — MCP server for agents

- **Date:** 2026-12-05
- **Branch:** `phase/09-mcp`
- **Done:** `apps/mcp` (stdio, `@modelcontextprotocol/sdk` 1.32, Zod schemas). Seven tools with agent-facing descriptions. Money calls send `Idempotency-Key`. A 202 reports "awaiting human approval, do not retry". A 403 becomes a plain-language reason. The API key is never logged. Bundled with esbuild to `dist/index.js`. `docs/mcp.md` has the Claude Code and Claude Desktop config.
- **Tests:** 8 passing (tool behaviour, idempotency, 202 and 403 mapping, input validation, key never in output). Stdio smoke test lists all seven tools.
- **Still open:** the three-act demo script `scripts/demo-agent.ts`.

## Mobile sign-in and live Overview

- **Date:** 2026-12-05
- **Branch:** `feat/mobile-signin-overview`
- **Done:** email one-time-code sign-in (`/login`), session stored in the device secure store, Overview reads the signed-in user's balance and pending top-ups through RLS.
- **Gaps:** Ledger, Transfers, Market and Account tabs are still placeholders.

## Phase 12 — Lint Fixes & System Audit

- **Date:** 2026-12-05
- **Branch:** `phase/12-lint-fixes`
- **PR:** [#39](https://github.com/arshahem-maker/50-50/pull/39), pending merge
- **Audit completed by:** Background agent (140k tokens)
  - Fixed 4 ESLint violations in mobile app (floating promise, unnecessary mutations, type conversions)
  - Verified: Lint, typecheck, test, build all PASS
  - Critical flows wired: agent-api, human-api, MCP server, web routes
- **Status:** Ready for security audit (PR 2) — RLS policies, Stripe key safety, SECURITY DEFINER authorization
- **Recommended next PRs:**
  1. Security audit: RLS, keys, DEFINER functions
  2. API contract audit: 15 endpoints vs openapi.yaml + error codes
  3. Financial correctness: ledger arithmetic, daily cap, mandate scoping

## Phase 13 — Money safety: idempotency and approval race

- **Date:** 2026-12-05
- **Branch:** `fix/approval-race`
- **Fixed:** F1 (idempotency hash written after the money RPC, so a different body could replay as success). The hash is now bound inside `wallet_purchase` and `wallet_transfer` under the wallet lock, with `IDEMPOTENCY_CONFLICT` on mismatch. The human transfer path now binds its body hash too. Conflicts never trigger a Stripe refund.
- **Fixed:** F5 (approve and decline raced, so money could move while the approval read as declined). Each decision now claims the approval with a conditional update.
- **Tests:** pgTAP 60/60 (new `03_idempotency_hash.test.sql`, 5 tests). Schema test updated for the new signatures. Deno shared tests 35/35. Typecheck, lint, unit pass.
- **Not yet tested:** the approval race and concurrent same-key requests need the live stack.
- **Decisions:** ADR 0008.
- **Open:** the 9 candidate findings from the audit that the verifiers did not check (usage limit), and the live Supabase advisors.

## Phase 14 — Webhook redelivery and tenant-scoped idempotency keys

- **Date:** 2026-12-05
- **Branch:** `fix/webhook-and-key-scope`
- **Deployed:** migration `…000010` and the functions to `agent-wallet` via `deploy-supabase` (run 47521363688). Live signatures confirmed service-role-only. Advisors: no ERROR; WARN only for leaked-password protection (Auth dashboard setting, not changed here).
- **Fixed:** stripe-webhook dedupe used row existence, so a failed event was dropped permanently when Stripe redelivered. It now dedupes on `processed_at`, re-drives unprocessed events, and fails loudly if marking processed fails.
- **Fixed:** idempotency keys were global (PK on key only), so one tenant's key could return another tenant's ledger id. Keys are now scoped `owner:key` in agent-api and human-api.
- **Deploy note:** keys stored before this change are unscoped. A retry of a pre-deploy request is treated as new and can execute again. Window is the key retention period; no DB backfill was done.
- **Still open from the audit:** F2 approval inserted before its idempotency row (agent-api); F4 Stripe charge key reuse after a refunded debit; F6 direct money-table writes from Edge Functions (needs RPCs); F7 top-up charges before the pending row, and non-atomic cap check; webhook `settle` silently no-ops on unknown refs.

## Phase 15 — Remaining audit findings

- **Date:** 2026-12-05
- **Branch:** `fix/audit-open-items`
- **Fixed:** F2 one-tap approvals claim the idempotency key before writing the approval. F4 failed debits tombstone the key after a successful refund, and purchases refuse keys tied to unfinished or failed attempts before charging. Refund errors no longer hide the original failure. F6 blocked attempts, mandate creation and agent revocation are functions, not direct writes. F7 top-ups reserve under the lock before charging, cap checks are atomic, and unknown webhook references are retried. Webhook settle for an unknown reference now raises and is retried.
- **Migration:** `20261205000011_audit_followups.sql`. Also widens the ledger guard to allow attaching a reference to a reserved top-up, and only that.
- **Tests:** pgTAP 67/67 (new `04_topup_and_agent_functions.test.sql`, 7 tests). Typecheck, lint, unit, Deno shared tests and Deno type-checks for all five functions pass.
- **Not verified live:** concurrent top-ups, approval-race and webhook-failure cases need the live stack. Covered by reasoning and unit tests only.
- **Not changed:** leaked-password protection is a dashboard setting on Auth. The advisor still reports it.
- **Decisions:** ADR 0009.

## Fraud & Risk integration — Phase 0 findings (preflight)

- **Date:** 2026-12-05. Branch `main` at `bdad33f`, clean. Linked project `pvbstfycgvcbktqzrang` (agent-wallet). Not Zeta.
- **Gate on main:** `pnpm i --frozen-lockfile`, `lint`, `typecheck`, `test` all pass.
- **Latest migration:** `20261205000011_audit_followups.sql`. This phase adds `20261205000013_risk_checks.sql` (renumbered: main took `…000012`). Next ADR number: 0011.
- **Risk secrets on production:** `RISK_MODEL_URL` and `RISK_MODEL_TOKEN` are **not set**. The app runs on the rules stub.
- **Discrepancy (secret exposure):** the Phase 0 secret check printed the names and stored values of every production Supabase secret into the session transcript. Nothing was written to the repo. Treat the listed production secrets as exposed and rotate them: `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `TOPUP_RUNNER_SECRET`, `SUPABASE_SECRET_KEYS`, `SUPABASE_JWKS`. The list command was run without a filter and should not be repeated.
- **Discrepancy (FK target):** the spec says `user_id references auth.users`. The repo's tables reference `public.profiles(id)`. `risk_checks` follows the repo.
- **Discrepancy (source value):** the spec uses `fail_closed`. The shared client returns `fallback` with `modelVersion: "fail-closed"`. The recorder maps `fallback` to `fail_closed`. The client's return shape is unchanged.
- **Schema (verified in migrations):** `approvals`(id, user_id, agent_id, action jsonb, reason_codes text[], risk_score numeric(4,3), status, expires_at, decided_at, created_at). `ledger_entries`(id, user_id, agent_id, kind, amount_cents bigint, counterparty_label, mandate_id, approval_id, request_text, risk_score numeric(4,3), reason_codes, decision, status, stripe_ref, created_at; append-only). `agents`(id, owner_id, name, status active|revoked, last_seen_at, created_at). `mandates`(id, user_id, agent_id, intent_text, max_cents, merchant_id, category, expires_at, single_use, status, stripe_token_id, created_at). `merchants`(id, name, category, verified, trust_score, is_demo, created_at). `wallets`(id, user_id unique, balance_cents, pending_cents, currency EUR, created_at). Every table has RLS; clients get select only on their own rows, and money tables are service-role writes only.
- **Human API:** `supabase/functions/human-api/index.ts`. Single `Deno.serve` router on `routeOf(req, FUNCTION_NAME)`. Auth: `requireUser` reads the bearer JWT and calls `userIdFromJwt`. Errors use `AgentWalletError` through `errorResponse`. Routes: `PUT /policy`, `POST /agents`, `POST /agents/:id/revoke`, `POST /approvals/:id/decide`, `POST /kill-switch`, `POST /setup-intent`, `POST /confirm-funding`, `POST /topup`, `POST /transfers`.
- **Risk callers:** `scoreRisk()` is called from `agent-api` (purchase, transfer) and from `risk-score` (service-role debug route). No other path.
- **Web data path:** server components read through `createServerSupabase()` (`apps/web/src/lib/supabase-server.ts`), as `settings/page.tsx` does. Client writes go through `apps/web/src/lib/human-api.ts`.

## Marketplace catalogue, web purchases and risk & autonomy settings

- **Date:** 2026-12-05
- **Branch:** `feat/marketplace-and-risk-policy`
- **Fixed:** the live marketplace showed "Could not load offers" because anonymous visitors could not read the catalogue.
- **Added:** 25 demo merchants and 43 offers by migration; "Buy with my agent" on the marketplace (real Agent API purchase); a "Risk & autonomy" page with autonomy presets, silent limit, daily cap and per-user risk thresholds used by `decideTier`.
- **Tests:** core unit (per-user thresholds, schema bounds and order), web unit (risk bands, presets), pgTAP (anon can read the catalogue). Lint, typecheck and unit pass locally.
- **Needs after merge:** run "Deploy Supabase"; set `AGENT_WALLET_DEMO_API_KEY` in Vercel (server-only) and redeploy.
- **Decisions:** ADR 0010.

## Kyvra brand, landing page, public demo account and Ask Claude to shop

- **Date:** 2026-12-05
- **Branch:** `feat/kyvra-demo`
- **Added:** Kyvra landing page at `/` with "Try the live demo"; public test-mode demo account by migration (€1,000 test money, connected test bank, agent "Kyvra shopper"); live Overview (balance, today's spend, tiers, recent activity, sign out); "Ask Claude to shop" (mandate from the human's words and budget, Claude buys through the Agent API).
- **Changed:** web theme to the Kyvra palette (light, WCAG AA text tones, Deep Olive navigation); marketplace purchases need a signed-in session.
- **Tests:** core unit (Claude request schema); e2e smoke now expects the landing page. Lint, typecheck and unit pass locally.
- **Needs after merge:** run "Deploy Supabase"; in Vercel set `DEMO_ACCOUNT_PASSWORD`, `AGENT_WALLET_DEMO_API_KEY` (new demo key) and `ANTHROPIC_API_KEY` (server-only), then redeploy.
- **Decisions:** ADR 0012.

## Agent / Human view toggle and fraud simulator

- **Date:** 2026-12-05
- **Branch:** `feat/view-toggle`
- **Added:** an Agent / Human switch in the sidebar (cookie, works without JavaScript); the human view shows Overview, Approvals, Fraud & Risk, Risk & autonomy, Account, Settings and Ledger, and its Overview shows what needs a decision instead of the Claude panel. "Simulate a fraud attempt" on the Overview replays three real attacks (hijacked agent, scam offer, gift-card cash-out) through the Agent API.
- **Fixed:** demo error text is readable on the Deep Olive section.
- **Tests:** web unit (view parsing and per-view navigation), core unit (scenario schema).
- **Decisions:** ADR 0012.
