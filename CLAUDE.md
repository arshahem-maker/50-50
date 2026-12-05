# CLAUDE.md — conventions for Agent Wallet

This repository builds **Agent Wallet**: humans connect a bank account once; AI agents then buy and transfer money inside platform-enforced limits.

The full build plan is in `docs/MASTER_BUILD_PROMPT.md`. Read the current phase's section fully before starting it.

## Workflow (every phase)

1. `git checkout main && git pull --ff-only origin main`
2. `git checkout -b phase/NN-slug`
3. Implement the phase.
4. Run `pnpm lint && pnpm typecheck && pnpm test` plus the phase's own checks.
5. Commit with Conventional Commits (`feat:`, `fix:`, `chore:`, `test:`, `docs:`, `ci:`, `refactor:`).
6. Push, open a PR to `main` with body `.github/pr-bodies/phase-NN.md`, wait for required checks, squash-merge, delete the branch.
7. Never push to `main` directly. Never merge with failing or pending required checks. Never use `--admin`.
8. Max 3 CI fix attempts per phase, then stop and report.

## Hard rules

- **Stripe test mode only.** Refuse and stop on any `sk_live_` key.
- **Do not touch** Supabase project `Zeta` (`vsufuxdfbspvqfdfmcpz`) or any other repository.
- **Money is integer cents** (`bigint` in Postgres, safe `number` in TS). Currency is EUR only. No floats.
- **Clients never write** `wallets`, `ledger_entries` or `mandates` directly. Money moves only through `SECURITY DEFINER` Postgres functions called by Edge Functions with the service role.
- **RLS on every table** in `public`. Every table migration includes explicit `grant` statements (projects created after 30 May 2026 need them for the Data API) and `revoke all ... from anon` where appropriate.
- **Agent API keys** are shown once, stored only as SHA-256 hashes, and identified by a non-secret prefix.
- **Fail closed.** If the risk service errors or takes longer than 1500 ms, any action above the silent limit becomes `one_tap`.
- **No secrets in the repo.** Use `.env.local`, Supabase secrets, GitHub Actions secrets or Vercel env vars. Commit only `*.env.example` with placeholders.
- TypeScript `strict: true`. No `any` without a reason comment. No `@ts-ignore`; use `@ts-expect-error` with a reason.
- All external input is validated with Zod schemas from `packages/core`.
- Design source of truth: `design/v1/index.html`. Do not edit it.

## Architecture summary

```
apps/web      Next.js (App Router), Tailwind v4 — agent console + human Account setup
apps/mobile   Expo SDK 58 (Expo Router) — same console + one-tap approvals
apps/mcp      MCP server (stdio) wrapping the Agent API
packages/core     money, mandates, tiers, risk contract, Zod schemas, error codes
packages/tokens   design tokens as TS + CSS variables
packages/supabase generated DB types + typed client factories
packages/config   shared tsconfig / eslint / prettier
supabase/         config, migrations, Edge Functions (agent-api, human-api, risk-score,
                  stripe-webhook, topup-runner), pgTAP tests, seed.sql
```

Design tokens (from `design/v1`): bg `#05070E`, panel `#0A0F1D`, panel2 `#0E1426`, line `#18203A`, text `#E8EEF8`, muted `#8C98AE`, dim `#5D6982`, cyan `#3EE6FF` (primary), violet `#8B7BFF` (policy/system), mint `#5EF2C0` (success/silent), amber `#FFC46B` (needs approval), coral `#FF8A5B` (blocked/danger). Fonts: Space Grotesk (sans), JetBrains Mono (mono). Dark only. Min touch target 44 px. Body text on backgrounds must meet WCAG AA 4.5:1.

Tier order (`decideTier`): paused → blocked; daily cap → blocked; purchase outside mandate → blocked; risk ≥ 0.80 → blocked; risk ≥ 0.35 → one_tap; new counterparty / unverified merchant → one_tap; above silent limit → one_tap; otherwise silent.

## Commands (target state; added by Phase 1+)

| Command | Purpose |
|---|---|
| `pnpm i` | install (frozen lockfile in CI) |
| `pnpm dev` | run dev servers |
| `pnpm build` | build all packages and apps |
| `pnpm lint` | ESLint, `--max-warnings 0` |
| `pnpm typecheck` | `tsc --noEmit` everywhere |
| `pnpm test` | unit tests |
| `pnpm test:db` | `supabase test db` (pgTAP) |
| `pnpm test:functions` | Deno tests for Edge Functions |
| `pnpm test:e2e` | Playwright |
| `pnpm gen:types` | regenerate `packages/supabase/src/database.types.ts` |
| `pnpm db:reset` | `supabase db reset` locally |

## Decisions

Record every non-obvious choice as a short ADR in `docs/decisions/NNNN-title.md`. Progress is logged in `docs/BUILD_LOG.md`.
