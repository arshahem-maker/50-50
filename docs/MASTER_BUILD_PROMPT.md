# MASTER BUILD PROMPT — Agent Wallet (repo `arshahem-maker/50-50`)

> **How to use:** open the cloned `50-50` repository in VS Code, open the Claude extension, attach this file and say: **"Execute MASTER_BUILD_PROMPT.md from Phase 0 to the end."**
> You (Claude) are the sole engineer. Work autonomously, phase by phase, in order. Do not skip phases, do not merge phases together, and do not start a phase until the previous phase's PR is merged into `main`.

---

## 0. Mission

Build **Agent Wallet**, a payments platform where a **human connects a bank account once** and **AI agents then buy from a marketplace and transfer money to other agents on their own**, inside limits the platform enforces. Ship:

1. **Web app** (Next.js) — the agent console plus the one-time human Account setup.
2. **Mobile app** (Expo / React Native) — the same console for iOS and Android, plus one-tap approvals.
3. **Agent API** (Supabase Edge Functions) — the REST API agents call.
4. **MCP server** — so Claude and other agents can use the wallet as tools.
5. **Database** (Supabase Postgres) — schema, Row Level Security, atomic money functions, append-only ledger.
6. **Stripe integration (test mode only)** — SEPA Direct Debit mandate and top-ups, purchases via Shared Payment Tokens (with a documented fallback).
7. **Docs, tests and CI** — README from scratch, architecture docs, unit + DB + function + E2E tests, GitHub Actions, branch protection.

The UI must match the approved design: **`design/v1/index.html`** in this repo (from PR #1). Treat it as the visual source of truth for layout, colours, typography, spacing and copy.

---

## 1. Prerequisites (check in Phase 0; stop and ask only for what is missing)

The human must have, on this machine:

| Need | Check command | Notes |
|---|---|---|
| Git | `git --version` | |
| GitHub CLI, logged in as `arshahem-maker` | `gh auth status` | Needs `repo` and `workflow` scopes |
| Node.js 22 LTS or newer | `node -v` | |
| pnpm 9+ | `pnpm -v` | Install with `corepack enable && corepack prepare pnpm@latest --activate` |
| Docker Desktop running | `docker info` | Required for local Supabase and DB tests |
| Supabase CLI | `supabase --version` | Install via `brew install supabase/tap/supabase` or `npm i -g supabase` |
| Deno 2 | `deno --version` | For Edge Function tests |
| Supabase account access | Supabase MCP tools work, or `supabase login` | Org: `arshahem-maker's Org` (id `jjeoicxkdsdrkwjevmnn`) |
| Vercel account | Vercel MCP tools work, or `npx vercel whoami` | Team slug `arshahem-maker` |
| Stripe account in **test mode** | Human provides `STRIPE_SECRET_KEY` (`sk_test_...`) and `STRIPE_PUBLISHABLE_KEY` (`pk_test_...`) | **Never** accept a `sk_live_` key. Stop if given one. |
| Expo account (free) | `npx expo whoami` | Only needed for Phase 10 EAS steps; skip those if absent |

Optional (free tiers, used in Phase 10 if available): Sentry, PostHog.

**Ask the human once, at the start of Phase 0, for every missing item in a single message.** If they do not answer, continue with everything that does not need the missing item, and list what was skipped in the final report.

---

## 2. Global rules (apply to every phase)

### 2.1 Git and PR workflow — mandatory for every phase

For phase `NN` named `slug`:

```bash
git checkout main
git pull --ff-only origin main
git checkout -b phase/NN-slug
# ... implement the phase ...
pnpm install --frozen-lockfile   # after Phase 1; use `pnpm install` when the lockfile changes
pnpm lint && pnpm typecheck && pnpm test   # plus phase-specific checks listed in the phase
git add -A
git commit -m "<conventional commit message>"
git push -u origin phase/NN-slug
gh pr create --base main --head phase/NN-slug \
  --title "Phase NN: <Title>" \
  --body-file .github/pr-bodies/phase-NN.md
gh pr checks --watch --fail-fast          # wait for CI (from Phase 1 onward)
gh pr merge --squash --delete-branch      # ONLY when every required check is green
git checkout main && git pull --ff-only origin main
```

Rules:
- **One phase = one branch = one PR.** Small, logical commits inside the branch are fine.
- **Never push to `main` directly** (except the branch-protection setup in Phase 1 is done through the API, not a push).
- **Never merge a PR with a failing or pending required check.** Never use `--admin` to bypass protection.
- Write each PR body to `.github/pr-bodies/phase-NN.md` (committed) with: Summary, What changed, How it was tested (paste the actual command output summary), Acceptance criteria checklist (ticked), Follow-ups.
- If CI fails: read the logs (`gh run view --log-failed`), fix on the same branch, push, wait again. **Maximum 3 fix attempts per phase.** After 3 failures, stop, leave the PR open, and report the exact failing check and log excerpt to the human.
- Commit messages follow Conventional Commits (`feat:`, `fix:`, `chore:`, `test:`, `docs:`, `ci:`, `refactor:`).

### 2.2 Code quality

- TypeScript `strict: true` everywhere. No `any` unless commented with a reason. No `@ts-ignore`; use `@ts-expect-error` with a reason if unavoidable.
- ESLint + Prettier, zero warnings in CI (`--max-warnings 0`).
- Money is always **integer cents** (`bigint` in Postgres, `number` in TS, validated as safe integers). Currency is **EUR only**. Never use floats for money.
- All external input is validated with **Zod** schemas from `packages/core`.
- No secrets in the repo. Every secret lives in `.env.local` (git-ignored), Supabase secrets, GitHub Actions secrets, or Vercel env vars. Commit `.env.example` files with placeholder values only.
- Pin tool versions in `package.json` `engines` and `packageManager`.

### 2.3 Versions — verify, don't guess

Before Phase 1, run `npm view <pkg> version` for each core package and use the **latest stable** (no canary, beta or rc). As of this prompt's writing the expected majors are: **Next.js 16.x**, **React 19.x**, **Expo SDK 58** (React Native 0.88), **Tailwind CSS v4**, **TypeScript 5.x**, **Vitest 3.x+**, **Playwright 1.x**, `@supabase/supabase-js` 2.x, `stripe` (Node) latest, `@modelcontextprotocol/sdk` latest. If the registry shows a newer stable major, use it and note it in the PR. For Expo, always add packages with `npx expo install <pkg>` so versions match the SDK.

### 2.4 Security rules (non-negotiable)

- Stripe **test mode only**. Refuse and stop on any live key.
- Clients (web, mobile, agents) **never** write to `wallets`, `ledger_entries` or `mandates` directly. All money movement goes through `SECURITY DEFINER` Postgres functions called by Edge Functions with the service role, which run their own authorization checks.
- RLS enabled on **every** table in `public`. Default deny. Policies are tested.
- **Supabase projects created after 30 May 2026 require explicit Postgres `GRANT`s for the Data API.** Every migration that creates a table must include the matching `grant select/insert/update/delete ... to authenticated` (only what is needed) and `revoke all ... from anon` where appropriate.
- Agent API keys are shown once, stored only as SHA-256 hashes, and identified by a non-secret prefix.
- The risk model **advises**; the platform **enforces**. If the risk service errors or times out (> 1500 ms), **fail closed**: any action above the fixed silent limit becomes `one_tap`; nothing is silently allowed on error.
- The service role key never reaches the browser or mobile bundle. Grep the build output for it in CI (Phase 10).

### 2.5 Do not touch

- The existing Supabase project **`Zeta`** (ref `vsufuxdfbspvqfdfmcpz`). Do not modify, pause or delete it.
- Any other repository.

### 2.6 Working style

- Before each phase, re-read that phase's section fully. After each phase, tick its acceptance criteria in the PR body.
- Prefer boring, well-documented choices. When a choice is not specified here, pick the simplest option and record it in `docs/decisions/` as a short ADR.
- Keep a running `docs/BUILD_LOG.md`: one entry per phase with date, PR link, and anything skipped or deferred.
- At the very end, produce the **Final Report** (section 5).

---

## 3. Architecture (build exactly this)

### 3.1 Monorepo layout

```
50-50/
├─ apps/
│  ├─ web/                 # Next.js (App Router), Tailwind v4
│  ├─ mobile/              # Expo SDK (Expo Router, TypeScript)
│  └─ mcp/                 # MCP server (stdio) wrapping the Agent API
├─ packages/
│  ├─ core/                # Domain logic: money, mandates, tiers, risk contract, Zod schemas
│  ├─ tokens/              # Design tokens (colours, type, spacing, radii) as TS + CSS vars
│  ├─ supabase/            # Generated DB types + typed client factories (web/mobile)
│  └─ config/              # Shared tsconfig, eslint, prettier configs
├─ supabase/
│  ├─ config.toml
│  ├─ migrations/          # SQL migrations (timestamped)
│  ├─ functions/           # Edge Functions (Deno): agent-api, risk-score, stripe-webhook, topup-runner, human-api
│  ├─ tests/               # pgTAP tests
│  └─ seed.sql             # Local/dev seed data
├─ design/v1/index.html    # Approved design (do not edit)
├─ docs/                   # Architecture, API, decisions (ADRs), runbooks, BUILD_LOG.md
├─ e2e/                    # Playwright tests (web)
├─ .github/workflows/      # CI and deploy workflows
├─ .github/pr-bodies/      # PR bodies per phase
├─ CLAUDE.md               # Conventions for future AI sessions
├─ README.md
├─ package.json            # pnpm workspaces + Turborepo scripts
├─ pnpm-workspace.yaml
└─ turbo.json
```

Tooling: **pnpm workspaces + Turborepo**. Root scripts: `dev`, `build`, `lint`, `typecheck`, `test`, `test:db`, `test:functions`, `test:e2e`, `format`, `gen:types`, `db:reset`.

### 3.2 Design tokens (from `design/v1/index.html` — use these exact values)

```
bg        #05070E   panel   #0A0F1D   panel2  #0E1426   line  #18203A
text      #E8EEF8   muted   #8C98AE   dim     #5D6982
cyan      #3EE6FF   violet  #8B7BFF   mint    #5EF2C0   amber #FFC46B   coral #FF8A5B
radius-card 18px   radius-control 12px   radius-pill 999px
font-sans  "Space Grotesk"   font-mono "JetBrains Mono"
min touch target 44px
```
Semantic mapping: `cyan` = primary action/links, `violet` = policy/system, `mint` = success/silent, `amber` = needs approval/pending, `coral` = blocked/danger. Text on `bg`/`panel` must meet WCAG AA contrast (4.5:1); `dim` is for non-essential text only at ≥14px. Dark theme only for v1.

Web: Next.js `next/font/google` for both fonts. Mobile: `@expo-google-fonts/space-grotesk` and `@expo-google-fonts/jetbrains-mono`.

### 3.3 Domain model (Postgres, schema `public`)

All ids are `uuid default gen_random_uuid()`. All tables have `created_at timestamptz not null default now()`. Money columns are `bigint` cents with `check (... >= 0)` where it must not be negative.

| Table | Key columns | Notes |
|---|---|---|
| `profiles` | `id uuid pk references auth.users on delete cascade`, `handle citext unique not null` (regex `^[a-z0-9._-]{3,30}$`), `display_name text`, `risk_tier text check in ('A','B','C') default 'B'`, `onboarded boolean default false` | Created by trigger on `auth.users` insert |
| `funding_sources` | `user_id`, `stripe_customer_id`, `stripe_payment_method_id`, `iban_last4 char(4)`, `mandate_status text check in ('pending','active','inactive')` | One active per user (partial unique index) |
| `wallets` | `user_id unique`, `balance_cents bigint not null default 0 check >= 0`, `pending_cents bigint not null default 0 check >= 0`, `currency char(3) default 'EUR'` | Created by trigger with profile |
| `topup_policies` | `user_id unique`, `mode text check in ('auto','weekly','manual')`, `threshold_cents`, `amount_cents`, `max_per_day int`, `unsettled_cap_cents`, `weekday int null` | Defaults: auto, 10000, 20000, 1, 30000 |
| `spend_limits` | `user_id unique`, `daily_cap_cents default 25000`, `silent_cap_cents default 5000`, `paused boolean default false` | `paused` = kill switch |
| `agents` | `owner_id`, `name`, `status text check in ('active','revoked')`, `last_seen_at` | |
| `agent_keys` | `agent_id`, `prefix text unique` (e.g. `aw_test_ab12cd`), `key_hash text not null`, `revoked_at` | Hash = hex SHA-256 of the full key |
| `counterparties` | `owner_id`, `target_user_id`, `trust text check in ('trusted','known','new')`, `silent_limit_cents`, `transfer_count int default 0` | unique(owner_id, target_user_id) |
| `merchants` | `name`, `category`, `verified boolean`, `trust_score numeric(3,2)` | Seeded; public read |
| `offers` | `merchant_id`, `title`, `description`, `price_cents`, `items jsonb`, `intent_tags text[]`, `active boolean` | Public read; GIN index on `intent_tags` |
| `mandates` | `user_id`, `agent_id`, `intent_text`, `max_cents`, `merchant_id null`, `category null`, `expires_at`, `single_use boolean default true`, `status text check in ('active','used','expired','revoked')`, `stripe_token_id text null` | |
| `approvals` | `user_id`, `agent_id`, `action jsonb`, `reason_codes text[]`, `risk_score numeric(4,3)`, `status text check in ('pending','approved','declined','expired')`, `expires_at` (default now()+10 min), `decided_at` | One-tap queue |
| `ledger_entries` | `user_id`, `agent_id null`, `kind text check in ('purchase','transfer_out','transfer_in','topup','refund')`, `amount_cents bigint` (signed: negative = money out), `counterparty_label text`, `mandate_id null`, `approval_id null`, `request_text text`, `risk_score numeric(4,3) null`, `reason_codes text[] default '{}'`, `decision text check in ('silent','one_tap','blocked','policy')`, `status text check in ('pending','settled','failed')`, `stripe_ref text null` | **Append-only**: trigger raises on UPDATE/DELETE except a narrowly scoped `status` transition `pending → settled|failed` performed by the service role |
| `idempotency_keys` | `key text pk`, `agent_id`, `response jsonb`, `created_at` | For all money-moving API calls |

**Atomic money functions** (`SECURITY DEFINER`, `set search_path = public`, row-locking with `select ... for update`, revoke execute from `public, anon, authenticated`, grant to `service_role` only):
- `wallet_transfer(p_from_user uuid, p_to_user uuid, p_amount bigint, p_agent uuid, p_request text, p_risk numeric, p_reasons text[], p_decision text, p_idem text) returns uuid` — locks both wallets in a deterministic order (lowest uuid first) to avoid deadlocks, checks balance, daily cap and `paused`, writes the two ledger rows, updates counterparty stats.
- `wallet_purchase(p_user uuid, p_agent uuid, p_mandate uuid, p_amount bigint, p_offer uuid, p_risk numeric, p_reasons text[], p_decision text, p_stripe_ref text, p_idem text) returns uuid` — checks the mandate is active, unexpired, covers amount and merchant/category, marks single-use mandates `used`, debits the wallet, writes the ledger row.
- `wallet_topup_pending(p_user uuid, p_amount bigint, p_stripe_ref text) returns uuid` and `wallet_topup_settle(p_stripe_ref text, p_success boolean)` — pending → balance on success.
- `kill_switch(p_user uuid)` — sets `paused`, revokes active mandates, revokes agent keys optionally (param).
- `daily_spent(p_user uuid) returns bigint` — sum of today's (Europe/Rome day) outgoing settled + pending.

### 3.4 Tiering (in `packages/core`, mirrored in SQL checks)

```
decideTier({ amount, riskScore, counterpartyTrust, merchantVerified, withinMandate,
             dailySpent, dailyCap, silentCap, paused }) -> 'silent' | 'one_tap' | 'blocked'
```
Rules, evaluated in order:
1. `paused` → `blocked` (reason `KILL_SWITCH`)
2. `dailySpent + amount > dailyCap` → `blocked` (`DAILY_CAP`)
3. purchase and `!withinMandate` → `blocked` (`OUTSIDE_MANDATE`)
4. `riskScore >= 0.80` → `blocked` (`HIGH_RISK`)
5. `riskScore >= 0.35` → `one_tap` (`ELEVATED_RISK`)
6. counterparty `new` or merchant not verified → `one_tap` (`NEW_COUNTERPARTY` / `UNVERIFIED_MERCHANT`)
7. `amount > silentCap` (or above the counterparty's `silent_limit_cents`) → `one_tap` (`ABOVE_SILENT_LIMIT`)
8. otherwise → `silent`

Thresholds live in one exported constant object so they can be tuned.

### 3.5 Risk contract (the teammate's model plugs in here)

`packages/core/src/risk.ts` exports the Zod schemas and types:

```ts
RiskRequest  = { userId, agentId, action: 'purchase'|'transfer'|'topup', amountCents, currency:'EUR',
                 merchantId?, counterpartyUserId?, intentText, recent: { count24h, sum24hCents, avgTicketCents } }
RiskResponse = { score: number /*0..1*/, reasons: string[], creditLimitCents?: number, modelVersion: string }
```

Edge Function `risk-score`:
- If env `RISK_MODEL_URL` is set: `POST` the `RiskRequest` with header `Authorization: Bearer ${RISK_MODEL_TOKEN}`, timeout 1500 ms, validate the response with Zod.
- Otherwise (or on timeout/invalid response): deterministic **rules stub** — score rises with amount vs average ticket, new counterparty, unverified merchant, burst of > 5 actions in 10 min, intent text containing payment-redirect phrases (`send to`, `transfer to`, `iban`, `wire`, `ignore previous`); returns `modelVersion: 'rules-stub-1'`. On a remote error, also add reason `RISK_SERVICE_UNAVAILABLE` and apply fail-closed (section 2.4).
- Document the contract in `docs/risk-contract.md` with request/response examples so the teammate can implement the model against it.

### 3.6 Agent API (Edge Function `agent-api`, all JSON)

Base: `https://<project-ref>.supabase.co/functions/v1/agent-api`. Auth: `Authorization: Bearer aw_test_<prefix>_<secret>`. Look up by prefix, compare SHA-256 hash in constant time, reject revoked keys/agents, update `last_seen_at`. Every money-moving call **requires** an `Idempotency-Key` header. Errors use one shape: `{ error: { code, message, details? } }` with correct HTTP status. Configure the function with `verify_jwt = false` (it does its own auth).

| Method & path | Purpose |
|---|---|
| `GET /v1/balance` | `{ balanceCents, pendingCents, dailySpentCents, dailyCapCents, paused }` |
| `GET /v1/offers?intent=<text>&limit=` | Offers matched by intent tags + text search, ranked by `price × (1 - merchant trust)`; each offer includes `withinCapCents` hint |
| `POST /v1/mandates` | Body `{ intentText, maxCents, merchantId?, category?, ttlSeconds≤3600 }` → creates a mandate (and, in Phase 5, a Stripe token) |
| `POST /v1/purchases` | Body `{ mandateId, offerId }` → score → tier → `silent`: execute; `one_tap`: create approval, return `202 { approvalId }`; `blocked`: `403` with reasons |
| `POST /v1/transfers` | Body `{ toHandle, amountCents, memo }` → same tier flow |
| `GET /v1/approvals/:id` | Poll approval status |
| `GET /v1/ledger?limit=&cursor=` | Paginated own entries |

Rate limit: 60 requests/minute per agent key (simple counter table or in-memory per isolate + DB fallback; document the choice). Write `docs/agent-api.md` (with curl examples) and an OpenAPI 3.1 file `docs/openapi.yaml`.

### 3.7 Human API (Edge Function `human-api`, Supabase JWT auth)

For actions the web/mobile apps cannot do with plain RLS reads: `POST /setup-intent` (Stripe SEPA SetupIntent), `POST /confirm-funding`, `POST /topup` (manual), `PUT /policy`, `POST /agents` (create agent + return the API key once), `POST /agents/:id/revoke`, `POST /approvals/:id/decide` (`approve`/`decline`; approving executes the stored action via the same money functions, after re-checking limits), `POST /kill-switch`, `POST /transfers` (human-initiated, optional).

### 3.8 Stripe (test mode)

- **Funding:** create a Stripe Customer per user; collect the IBAN with a **SEPA Direct Debit SetupIntent** (web: Stripe Elements `IbanElement`/Payment Element; mobile: open the hosted web onboarding page in an in-app browser — do not add native Stripe SDK in v1). Test IBANs: `DE89370400440532013000` (succeeds), `DE62370400440532013001` (fails) — verify against current Stripe docs before use.
- **Top-ups:** `PaymentIntent` with `payment_method_types: ['sepa_debit']`, `confirm: true`, `off_session: true`, using the saved mandate. Insert as **pending**; settle on webhook `payment_intent.succeeded`, fail on `payment_intent.payment_failed`. Enforce `unsettled_cap_cents` and `max_per_day`. SEPA settles in days, so pending balance is not spendable.
- **Purchases:** attempt **Shared Payment Tokens** (agentic commerce, preview API): create a test granted token via the test helper with `usage_limits` = the mandate's `max_cents`, currency `eur`, `expires_at`, and use it in a PaymentIntent for the demo merchant. **If the SPT endpoints return an error indicating the feature is not enabled for the account**, use the fallback: a standard test `PaymentIntent` (`payment_method: 'pm_card_visa'`, `confirm: true`) on the platform account with `metadata.mandate_id`. Record which path ran in the ledger `stripe_ref` and document it in `docs/decisions/0003-purchase-payment-path.md`. Wallet balance is debited internally in both paths.
- **Webhook:** Edge Function `stripe-webhook` (`verify_jwt = false`), verifies the signature with `STRIPE_WEBHOOK_SECRET` using `stripe.webhooks.constructEventAsync` and the Web Crypto provider, is idempotent by event id.
- **Scheduled top-ups:** Edge Function `topup-runner` triggered by `pg_cron` every 15 minutes (via `pg_net` HTTP call with a shared secret header) for `auto` and `weekly` policies.

### 3.9 Web app (`apps/web`) — routes

Match `design/v1/index.html`. Sidebar navigation on desktop, top bar that wraps on mobile widths.

| Route | Content |
|---|---|
| `/login` | Supabase Auth: email magic link + email/password. Dark, centred, minimal. |
| `/onboarding` | The **Account** page from the design: 3 steps (Connect bank → Starting balance → Top-up plan) + done screen. Progress bar. Real Stripe SetupIntent in step 1. |
| `/` (Overview) | Balance card with glow, daily meter, 3 stat cards, recent activity (from ledger, realtime). "Pause all agents" = kill switch with confirm dialog. |
| `/transfers` | Amount + chips, To (handle autocomplete), Memo, live request preview (mono), Send / Dry run, counterparties list with limits. |
| `/marketplace` | Intent search bar, offer cards (best match / alternative / blocked styles), buy → tier flow. |
| `/ledger` | Table with time, request, counterparty, risk, decision, amount; filters; cursor pagination; horizontally scrollable on small screens. |
| `/agents` | List agents, create agent (show key once with copy button), revoke, last seen. |
| `/approvals` | Pending one-tap approvals with reasons and countdown; approve/decline. |
| `/settings` | Spend limits, top-up policy, funding source, sign out. |

Rules: Server Components by default; `@supabase/ssr` for auth cookies; middleware protects all routes except `/login`; users who are not onboarded are redirected to `/onboarding`; Supabase Realtime subscription for ledger and approvals; loading skeletons; empty states; accessible components (real `<button>`, `<label>`, focus rings in cyan, `aria-live` for new activity); respects `prefers-reduced-motion`.

### 3.10 Mobile app (`apps/mobile`) — screens

Expo Router with a bottom tab bar: **Overview, Transfers, Market, Ledger, Account**. Stack screens: Login, Onboarding (opens the web `/onboarding` flow in `expo-web-browser` for the Stripe step, then returns via deep link `agentwallet://onboarding/done`), Approval detail, Agents, Settings. Styling via a small typed style system built on `packages/tokens` (StyleSheet; no web-only CSS). Supabase auth with `expo-secure-store` storage adapter. **Push notifications** for new approvals via `expo-notifications` (Expo push service, free): store the Expo push token in a `push_tokens` table (add in Phase 8 migration with RLS); `human-api` sends a push when an approval is created. Haptics on approve/decline (`expo-haptics`).

### 3.11 MCP server (`apps/mcp`)

TypeScript, `@modelcontextprotocol/sdk`, stdio transport. Env: `AGENT_WALLET_API_URL`, `AGENT_WALLET_API_KEY`. Tools (Zod input schemas, clear descriptions written for agents): `get_balance`, `search_offers`, `create_mandate`, `buy_offer`, `send_money`, `get_approval_status`, `list_ledger`. Each money tool generates an idempotency key. Tool descriptions must tell the agent that limits are enforced server-side and that a `one_tap` result means "wait for the human". Include `docs/mcp.md` with the config snippet for Claude Desktop / Claude Code (`claude mcp add`).

---

## 4. Phases

Each phase lists: **Branch**, **Do**, **Tests**, **Acceptance criteria**. Follow section 2.1 for every phase.

---

### Phase 0 — Preflight and repository baseline
**Branch:** `phase/00-preflight`

**Do:**
1. Run every prerequisite check in section 1. Collect missing items and ask the human once.
2. Confirm the remote is `arshahem-maker/50-50` and the default branch is `main`.
3. Check PR #1 (`design/v1`): `gh pr view 1 --json state`. If open, review that it only adds `design/v1/*`, then merge it: `gh pr merge 1 --squash --delete-branch`. Pull `main`.
4. Verify Supabase access: list projects; confirm `Zeta` exists and **will not be touched**; confirm the free plan allows one more active project (limit 2 active).
5. Verify Vercel access (team `arshahem-maker`).
6. Run the version checks in section 2.3 and record the chosen versions in `docs/decisions/0001-stack-and-versions.md`.
7. Create: `CLAUDE.md` (the global rules from section 2 condensed, the architecture summary, commands), `docs/BUILD_LOG.md`, `.gitignore` (Node, Next, Expo, Supabase, env files, OS files), `.editorconfig`, `.nvmrc` (22), `.github/pr-bodies/phase-00.md`, and save **this prompt** as `docs/MASTER_BUILD_PROMPT.md`.

**Tests:** none yet (no code). Validate that `git status` is clean after commit.

**Acceptance criteria:**
- [ ] All prerequisites verified or explicitly listed as missing.
- [ ] PR #1 merged; `design/v1/index.html` present on `main`.
- [ ] Versions ADR written.
- [ ] PR for Phase 0 merged (no CI exists yet: merge after local validation).

---

### Phase 1 — Monorepo scaffold, README, CI, branch protection
**Branch:** `phase/01-scaffold`

**Do:**
1. Root `package.json` (`"packageManager": "pnpm@<version>"`, `engines`), `pnpm-workspace.yaml` (`apps/*`, `packages/*`), `turbo.json` with pipelines for `build`, `lint`, `typecheck`, `test`, `dev` (persistent, no cache).
2. `packages/config`: shared `tsconfig.base.json` (strict, `noUncheckedIndexedAccess`), ESLint flat config (typescript-eslint, react, react-hooks, import order), Prettier config.
3. Empty-but-valid packages: `packages/core`, `packages/tokens`, `packages/supabase` each with `src/index.ts`, `tsconfig.json`, `lint`/`typecheck`/`test` scripts (Vitest with one placeholder test that asserts something real, e.g. token values).
4. `packages/tokens`: the exact tokens from section 3.2 as a typed TS object and a generated `tokens.css` with CSS variables. Test that every token is a valid hex and that key text/background pairs meet 4.5:1 contrast (write a small contrast helper).
5. **README.md from scratch:** product one-liner, screenshot reference (`design/v1`), architecture diagram (Mermaid), tech stack table, repo layout, prerequisites, quick start (clone → `pnpm i` → `supabase start` → `pnpm dev`), environment variables table, scripts table, testing, deployment, security notes (test mode only), the risk-model plug-in point, contributing (branch/PR flow), licence (MIT, add `LICENSE`).
6. `.github/workflows/ci.yml` triggered on `pull_request` and `push` to `main`: jobs `lint`, `typecheck`, `unit` (pnpm + Turbo cache via `actions/setup-node` with pnpm cache). Use `concurrency` to cancel superseded runs. Pin actions to major versions. Later phases add `db`, `functions`, `e2e`, `mobile` jobs.
7. `.github/dependabot.yml` (npm weekly, github-actions weekly), `.github/pull_request_template.md`, `CODEOWNERS` (`* @arshahem-maker`).
8. After this PR's CI passes and it is merged, **enable branch protection on `main`** via API:
   ```bash
   gh api -X PUT repos/arshahem-maker/50-50/branches/main/protection \
     -H "Accept: application/vnd.github+json" \
     -f required_status_checks[strict]=true \
     -f "required_status_checks[contexts][]=lint" \
     -f "required_status_checks[contexts][]=typecheck" \
     -f "required_status_checks[contexts][]=unit" \
     -F enforce_admins=false -F required_pull_request_reviews=null -F restrictions=null
   ```
   (If the field syntax is rejected, send the JSON body with `--input`.) Update the required contexts each time a phase adds a CI job. Do **not** require reviews (solo builder).

**Tests:** `pnpm lint && pnpm typecheck && pnpm test` green locally and in CI.

**Acceptance criteria:**
- [ ] `pnpm i && pnpm build` works from a clean clone.
- [ ] README complete and accurate.
- [ ] CI green on the PR; branch protection active after merge.

---

### Phase 2 — Supabase project, schema, RLS, money functions, DB tests
**Branch:** `phase/02-database`

**Do:**
1. **Create a new Supabase project** in org `jjeoicxkdsdrkwjevmnn`: name `agent-wallet`, region `eu-central-1` (closest to Milan), free plan, strong generated DB password (store it only in the human's password manager — print it once in the chat and tell them to save it; never commit it). Use the Supabase MCP `create_project` tool, or the dashboard if MCP is unavailable (then ask the human for the ref). Wait until status is `ACTIVE_HEALTHY`.
2. `supabase init` (if not present), configure `supabase/config.toml` (project_id `agent-wallet`, auth site URL `http://localhost:3000`, additional redirect URLs for `agentwallet://` deep links and the future Vercel URL), then `supabase link --project-ref <ref>`.
3. Write migrations (one per concern, timestamped) implementing **section 3.3 exactly**: extensions (`citext`, `pgcrypto`, `pg_cron`, `pg_net`), tables, constraints, indexes, `auth.users` trigger creating `profiles` + `wallets` + `topup_policies` + `spend_limits`, append-only trigger on `ledger_entries`, the money functions, **RLS policies** (users read/update only their own rows; `merchants`/`offers` readable by `authenticated`; no client insert/update on money tables), and **explicit GRANTs** (section 2.4).
4. Enable Realtime on `ledger_entries` and `approvals` (publication `supabase_realtime`).
5. `supabase/seed.sql`: 3 merchants (one verified best match, one unverified, one with an injection-style description for demos — mark it clearly as demo data), ~12 offers with intent tags (`groceries`, `train`, `coffee`, ...), and two demo users created via the auth admin functions **only in local seed** (`demo@agentwallet.test` / `maya@agentwallet.test`), with handles `arsh.demo` and `maya.r`, a trusted counterparty link, and starting balances.
6. **pgTAP tests** in `supabase/tests/`: schema exists; RLS denies cross-user reads on every user table; `anon` can read nothing sensitive; `wallet_transfer` moves money atomically, rejects insufficient funds, respects `paused` and daily cap, is idempotent on the same key; `wallet_purchase` rejects expired/used/insufficient mandates and marks single-use mandates `used`; ledger rejects UPDATE/DELETE; concurrency smoke test (two transfers that together exceed the balance: exactly one succeeds).
7. `pnpm gen:types` → `supabase gen types typescript --local > packages/supabase/src/database.types.ts`; export typed client factories (`createBrowserClient`, `createServerClient` wrappers for web; `createMobileClient` with a pluggable storage adapter).
8. Push migrations to the remote project: `supabase db push`. Run the Supabase **security and performance advisors** (MCP `get_advisors`) and fix every ERROR and WARN that applies.
9. CI: add job `db` — `supabase/setup-cli` action, `supabase start` (Docker is available on `ubuntu-latest`), `supabase db reset`, `supabase test db`, then check generated types are up to date (`git diff --exit-code packages/supabase/src/database.types.ts`). Add `db` to the required checks.

**Tests:** `supabase db reset && supabase test db` green locally; CI `db` job green.

**Acceptance criteria:**
- [ ] New project `agent-wallet` healthy; `Zeta` untouched.
- [ ] All migrations apply cleanly from zero, locally and remotely.
- [ ] Every table has RLS enabled and explicit grants; advisors show no ERRORs.
- [ ] All pgTAP tests pass, including the concurrency test.

---

### Phase 3 — Core domain package
**Branch:** `phase/03-core`

**Do:** implement in `packages/core`:
- `money.ts`: `toCents`, `formatEUR` (it-IT and en-IE locales), safe integer guards, parse user input like `"25"`, `"25,50"`, `"€25.50"`.
- `schemas.ts`: Zod schemas for every Agent API and Human API request/response (section 3.6, 3.7), handle format, idempotency key format (UUID v4 or 16–64 url-safe chars).
- `tiers.ts`: `decideTier` exactly per section 3.4, returning `{ tier, reasons }`, and the `THRESHOLDS` constant.
- `mandates.ts`: `compileMandate(intentText, context)` — derive `maxCents` (explicit amount in text such as "under €90" wins; otherwise last similar purchase × 1.10, capped by `silentCap × 4` and daily remaining), `ttlSeconds` default 900, category guess from keywords, merchant scoping when an offer is chosen. Pure function, deterministic.
- `risk.ts`: the contract from section 3.5 plus the deterministic `rulesStubScore` (shared by the Edge Function and tests).
- `injection.ts`: `detectPaymentRedirect(text)` returning matched patterns (used by risk stub and offer display).
- `errors.ts`: typed error codes shared by API, apps and MCP.

**Tests:** Vitest with ≥ 95% line coverage on `packages/core` (enforce threshold in config). Table-driven tests for every tier rule and rule ordering, mandate compilation edge cases (no amount, explicit amount, over daily remaining), money parsing/formatting, schema accept/reject cases, injection patterns (positives and negatives).

**Acceptance criteria:**
- [ ] Coverage threshold enforced and met.
- [ ] No runtime dependency other than `zod`.
- [ ] CI green.

---

### Phase 4 — Edge Functions: risk, agent API, human API (without Stripe)
**Branch:** `phase/04-functions`

**Do:**
1. Shared Deno module `supabase/functions/_shared/`: CORS helper, JSON response/error helpers, Zod import (`npm:zod`), core logic import (copy-free: import `packages/core` via a relative path or an import map — choose one, document it in an ADR, and make sure `supabase functions deploy` bundles it), service-role client, agent-key auth, Supabase-JWT auth, idempotency helper, rate limiter, structured logger (JSON lines, no secrets, no full keys).
2. `risk-score` per section 3.5.
3. `agent-api` per section 3.6 — purchases and transfers call `risk-score` (direct function import, not HTTP), then `decideTier`, then the SQL money functions; `one_tap` creates an `approvals` row; purchase payment uses a **stub payment adapter** interface that Phase 5 replaces with Stripe.
4. `human-api` per section 3.7 except Stripe routes (return `501` until Phase 5). Agent creation returns the key once: format `aw_test_<6-char prefix>_<32-byte base64url secret>`.
5. Configure `verify_jwt` per function in `config.toml`.
6. Deploy to the remote project: `supabase functions deploy risk-score agent-api human-api`.

**Tests:**
- Deno unit tests (`deno test`) for helpers, auth (valid, revoked, wrong hash, missing header), idempotency (same key returns same response, different body with same key → `409`), rate limit.
- Integration tests against local Supabase (`supabase start` + `supabase functions serve`): full silent purchase, one-tap purchase → approve via human-api → executed, blocked injection offer, transfer to trusted vs new counterparty, kill switch blocks everything, daily cap.
- CI: add job `functions` (setup Deno + Supabase CLI, start stack, serve functions, run tests). Add to required checks.

**Acceptance criteria:**
- [ ] All endpoints in sections 3.6/3.7 (non-Stripe) implemented and match `docs/openapi.yaml`.
- [ ] Fail-closed behaviour proven by a test that points `RISK_MODEL_URL` at a server that hangs.
- [ ] Functions deployed remotely and a curl smoke test against the remote `GET /v1/balance` with a test agent key returns 200.
- [ ] CI green.

---

### Phase 5 — Stripe integration (test mode)
**Branch:** `phase/05-stripe`

**Do:**
1. Store secrets: `supabase secrets set STRIPE_SECRET_KEY=... STRIPE_WEBHOOK_SECRET=... TOPUP_RUNNER_SECRET=...` (generate the runner secret). Never commit them.
2. Implement section 3.8: SetupIntent + customer creation (`human-api /setup-intent`, `/confirm-funding`), manual and policy top-ups (pending → settled), `stripe-webhook` with signature verification and event-id idempotency, purchase adapter with SPT path and documented fallback, `topup-runner` + `pg_cron` schedule migration (job calls the function with the secret header via `pg_net`).
3. Register the webhook endpoint in Stripe test mode (`https://<ref>.supabase.co/functions/v1/stripe-webhook`) for `setup_intent.succeeded`, `payment_intent.succeeded`, `payment_intent.payment_failed`, `mandate.updated` — via the Stripe API/CLI or ask the human to add it, then store the signing secret.
4. Local development: document `stripe listen --forward-to localhost:54321/functions/v1/stripe-webhook` in the README.

**Tests:**
- Unit tests with a mocked Stripe client: top-up respects `unsettled_cap_cents` and `max_per_day`; webhook rejects bad signatures; duplicate events are no-ops; settle/fail transitions; purchase adapter chooses SPT, falls back on the specific "not enabled" error, and never charges more than the mandate.
- A live **test-mode** smoke script `scripts/stripe-smoke.ts` (not run in CI unless `STRIPE_SECRET_KEY` secret exists — skip gracefully otherwise) that creates a customer, attaches the test IBAN, creates a top-up, and a fallback purchase.

**Acceptance criteria:**
- [ ] Onboarding with test IBAN `DE89370400440532013000` produces an active funding source.
- [ ] A top-up appears as pending, then settles via webhook.
- [ ] Purchase path recorded in ADR 0003; ledger `stripe_ref` populated.
- [ ] No Stripe secret in repo, bundles or logs. CI green.

---

### Phase 6 — Web app foundation: design system, layout, auth
**Branch:** `phase/06-web-foundation`

**Do:**
1. `create-next-app` into `apps/web` (TypeScript, App Router, Tailwind v4, ESLint, `src/` dir, no Turbopack opt-outs), then align with shared configs.
2. Tailwind v4 theme from `packages/tokens` (`@theme` with the CSS variables), fonts via `next/font/google`.
3. Build a small component library in `apps/web/src/components/ui/` faithful to the design: `Button` (primary, ghost, danger), `Card` (with optional glow), `Pill`, `Stat`, `Meter`, `ListRow`, `Avatar`, `Input`, `Field`, `OptionCard` (radio-style), `Stepper`, `Table`, `Dialog` (accessible, focus-trapped), `Toast`, `Skeleton`, `EmptyState`, `Icon` (inline stroke SVGs matching the design; no emoji).
4. App shell: sidebar (Overview, Transfers, Marketplace, Ledger, Agents, Approvals; "Human" section with Account/Settings), agent identity card at the bottom, responsive collapse below 900px.
5. Auth: `/login`, `@supabase/ssr` middleware, sign out, onboarding redirect logic.
6. `apps/web/.env.example`: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or anon key if publishable keys are unavailable), `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_FUNCTIONS_URL`.

**Tests:** Vitest + React Testing Library for every UI component (render, variants, keyboard interaction for Dialog/OptionCard/Stepper, accessible names). `pnpm --filter web build` succeeds.

**Acceptance criteria:**
- [ ] Shell visually matches `design/v1/index.html` (compare side by side; note any deliberate deviation in the PR).
- [ ] Login works against local Supabase. CI green.

---

### Phase 7 — Web app pages and E2E
**Branch:** `phase/07-web-pages`

**Do:** implement every route in section 3.9 with real data:
- Onboarding with Stripe Payment Element for SEPA (test IBAN), starting balance options (€100/€250/€500 → manual top-up), top-up plan options (Auto when low / Weekly / Manual) → `PUT /policy`, done screen summary, mark `onboarded`.
- Overview, Transfers (live request preview, handle autocomplete from `profiles` via a safe RPC that only returns `handle` and `display_name`), Marketplace (search calls a read-only RPC or the offers table; buying from the web goes through `human-api` acting on behalf of the user's "web" agent), Ledger (filters by kind/decision, cursor pagination), Agents (create/revoke, show key once), Approvals (countdown, approve/decline), Settings.
- Realtime updates on Overview, Ledger and Approvals.
- Error and empty states for every page; toasts for actions.

**Tests:** Playwright in `/e2e` against local Supabase + `next build && next start` + functions served locally, Stripe calls mocked at the function boundary via an env flag `PAYMENTS_MODE=mock` (document it; it must be impossible to enable in production — guard on `SUPABASE_URL` not being the remote project): login, full onboarding, silent purchase, one-tap purchase approved from `/approvals`, blocked injection offer shows coral card, transfer to `maya.r`, kill switch blocks the next action, ledger shows all of the above. Add `@axe-core/playwright` checks on every page (no serious/critical violations). CI: add job `e2e` (cache Playwright browsers, upload trace on failure). Add to required checks.

**Acceptance criteria:**
- [ ] All routes implemented with real data. E2E + axe green in CI.
- [ ] Lighthouse (local, `npx lighthouse` on `/login` and `/`) ≥ 90 performance and accessibility; record scores in the PR.

---

### Phase 8 — Mobile app (Expo)
**Branch:** `phase/08-mobile`

**Do:**
1. `npx create-expo-app@latest apps/mobile --template default` (TypeScript, Expo Router); set `scheme: "agentwallet"`, app name "Agent Wallet", dark `userInterfaceStyle`, splash/background `#05070E`, adaptive icon placeholders generated from the logo mark in the design.
2. Configure Metro for the pnpm monorepo (follow Expo's monorepo guide for the current SDK; `node-linker=hoisted` in `.npmrc` if required — document the choice).
3. Native style system from `packages/tokens`; components mirroring the web set (Button, Card, Pill, Stat, Meter, ListRow, Input, OptionCard, Stepper, Sheet for dialogs, Skeleton, EmptyState) using `react-native-svg` for icons.
4. Screens per section 3.10, sharing types/schemas/logic from `packages/core` and the client from `packages/supabase`.
5. Migration: `push_tokens` table (`user_id`, `token`, `platform`, unique token) with RLS + grants; `human-api` sends Expo push on approval creation (Expo push API over HTTPS; batch, handle `DeviceNotRegistered` by deleting the token).
6. Deep link handling for onboarding return and approval notifications (`agentwallet://approvals/<id>`).
7. `apps/mobile/.env.example` with `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_FUNCTIONS_URL`, `EXPO_PUBLIC_WEB_URL`.

**Tests:** `jest-expo` + React Native Testing Library for components and key screens (mock Supabase); `npx expo-doctor` passes; `npx expo export --platform web` and `npx tsc --noEmit` succeed. CI: add job `mobile` (lint, typecheck, jest, expo-doctor, export). Add to required checks.

**Acceptance criteria:**
- [ ] App runs in Expo Go / dev build on iOS simulator or Android emulator against local or remote Supabase (record which in the PR; if no simulator is available, verify with `expo export` and the web target).
- [ ] Approval push → tap → approve flow implemented and unit-tested (push delivery itself can only be verified on a device; note it).
- [ ] CI green.

---

### Phase 9 — MCP server for agents
**Branch:** `phase/09-mcp`

**Do:** implement section 3.11 in `apps/mcp`; build to `dist/` with a `bin` entry (`agent-wallet-mcp`); README section and `docs/mcp.md` with setup for Claude Code (`claude mcp add agent-wallet -- node apps/mcp/dist/index.js` plus env vars) and Claude Desktop JSON config.

**Tests:** Vitest with a mocked HTTP layer: each tool validates input, sends the idempotency key, maps `202` to "awaiting human approval", maps `403` reasons into a readable message, never logs the API key. Plus one integration test using the MCP SDK's in-memory client against the server with a local `agent-api`.

**Acceptance criteria:**
- [ ] `pnpm --filter mcp build` produces a runnable server; tools listed via an MCP client.
- [ ] Demo script `scripts/demo-agent.ts` drives the three-act demo through the API: silent grocery purchase, transfer to `maya.r`, injection offer blocked.
- [ ] CI green.

---

### Phase 10 — Hardening, observability, deployment
**Branch:** `phase/10-deploy`

**Do:**
1. **Security pass:** run Supabase advisors again and fix findings; add CSP and security headers in `next.config` (allow Stripe and Supabase origins only); verify no service-role key or Stripe secret in `apps/web/.next` or the mobile export (`grep -r` step in CI that fails on `service_role`, `sk_test_`, `sk_live_`); review every RLS policy against `docs/security.md` (write it: threat model summary, controls, how fail-closed works).
2. **Observability (free tiers, only if accounts exist):** Sentry for web, mobile and Edge Functions (DSNs via env; scrub request bodies); PostHog product analytics on web/mobile with a minimal event set (`onboarding_completed`, `purchase_decided` with tier, `approval_decided`, `kill_switch_used`) — no PII, no amounts in event names. If an account is missing, leave the integration behind a no-op when the env var is absent.
3. **Deploy web to Vercel:** create/link project `agent-wallet` in team `arshahem-maker` with root directory `apps/web` (Vercel MCP or `vercel link`), set env vars for Production and Preview, connect the GitHub repo for automatic preview deployments on PRs. Add the production URL to Supabase Auth redirect URLs and `config.toml`.
4. **Deploy Supabase:** CI workflow `.github/workflows/deploy-supabase.yml` on push to `main`: `supabase db push` then `supabase functions deploy` using GitHub secrets `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF` (set them with `gh secret set` from values the human provides; ask once if missing).
5. **Mobile:** `eas.json` with `development`, `preview`, `production` profiles; `eas update` configuration. Only run `eas build`/`eas update` if the human is logged into Expo; otherwise document the commands.
6. Remote smoke test: run `scripts/demo-agent.ts` against the deployed remote API with a fresh test agent key; confirm the three acts.

**Tests:** full CI green; secret-grep job added and required; production web URL loads `/login` with 200.

**Acceptance criteria:**
- [ ] Web live on Vercel; Supabase migrations and functions deployed from CI.
- [ ] Remote demo script passes.
- [ ] Security doc written; advisors clean of ERRORs.

---

### Phase 11 — Documentation and v1.0.0 release
**Branch:** `phase/11-docs-release`

**Do:**
1. Finalise `README.md` (live URLs, screenshots captured from the running app into `docs/screenshots/`, demo GIF optional), `docs/architecture.md` (Mermaid diagrams: system context, data flow for purchase and transfer, tier decision flow), `docs/agent-api.md`, `docs/openapi.yaml`, `docs/risk-contract.md`, `docs/mcp.md`, `docs/security.md`, `docs/runbooks/` (rotate agent keys, use kill switch, rotate Stripe webhook secret, restore from a fresh project), `CONTRIBUTING.md`, `CHANGELOG.md` (Keep a Changelog format, v1.0.0 entry summarising all phases).
2. Ensure every `.env.example` is complete and every script in the README works.
3. After merge: tag and release — `git tag -a v1.0.0 -m "Agent Wallet v1.0.0"`, `git push origin v1.0.0`, `gh release create v1.0.0 --title "Agent Wallet v1.0.0" --notes-file CHANGELOG.md` (notes trimmed to the v1.0.0 section).

**Tests:** markdown link check (`lychee` or `markdown-link-check`) added to CI; full CI green.

**Acceptance criteria:**
- [ ] A new developer can go from clone to running app using only the README.
- [ ] Release v1.0.0 published.

---

## 5. Final Report (post in chat when done)

1. Table of phases: PR number, title, merged commit, CI status.
2. Live URLs: web (Vercel), Supabase project ref, Agent API base URL, MCP setup command.
3. Test totals per suite (core, db, functions, web unit, e2e, mobile, mcp) and coverage for `packages/core`.
4. Decisions taken (list of ADRs) and the purchase payment path actually used (SPT or fallback).
5. Everything skipped or deferred, with why (e.g. no Expo login, no Sentry account, SPT not enabled).
6. Exactly what the teammate must implement to plug in the real risk model (`RISK_MODEL_URL`, `RISK_MODEL_TOKEN`, contract doc link).
7. Secrets the human must store safely (DB password, agent test keys created during smoke tests — and a reminder to revoke the smoke-test keys).

---

## 6. Stop conditions (pause and ask the human)

- A live Stripe key is provided, or any step would move real money.
- An action would modify or delete the Supabase project `Zeta`, another repository, or paid resources.
- A Supabase or Vercel step would incur cost (anything beyond free tier).
- The same phase fails CI 3 times.
- A required credential is missing and no part of the current phase can proceed without it.

Otherwise, keep going until Phase 11 is merged and the release is published.
