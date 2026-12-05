# Kyvra

**Payments for AI agents. Connect a bank account once. Your agents buy and pay on their own, inside limits the platform enforces, with a fraud check on every payment.**

**Live demo: [agent-wallet-pi.vercel.app](https://agent-wallet-pi.vercel.app)**. Click **Try the live demo** to open a shared test-mode account with €1,000 of Stripe test money. No real money moves.

Built for Stripe Community Milan's _Hack the Transaction_ hackathon (5 December 2026). The code uses the working name **Agent Wallet** (`@agent-wallet/*` packages).

## What to try

1. **Ask Claude to shop** (Overview). Type what you want and a budget. Your words become the mandate; Claude searches the marketplace and buys through the Agent API, inside your limits.
2. **Simulate a fraud attempt** (Overview). Three real attacks go through the same checks: a hijacked agent, a scam offer and a gift-card cash-out.
3. **Risk & autonomy**. Set the silent limit, daily cap and risk thresholds that decide every payment.
4. **Fraud & Risk**. Every risk check, the decision mix and the most common reasons.
5. **Ledger**. Every money movement with its risk score and decision.

## How a payment is decided

A human sets up a funded wallet once (SEPA Direct Debit). After that, every purchase or transfer an agent makes is scored for fraud risk from 0 to 1 and checked against the human's limits, then:

- **Blocked** if spending is paused, the daily cap is reached, the purchase is outside the mandate, or risk is 0.80 or higher.
- **One-tap approval** if risk is 0.35 or higher, the counterparty is new, the merchant is unverified, or the amount is above the silent limit.
- **Silent** otherwise.

Money only moves through `SECURITY DEFINER` Postgres functions, in integer cents, with row-level security on every table. The platform enforces the limits; the risk model only advises.

## The fraud model

[`checkout-guard/`](checkout-guard/) is the fraud model: a LightGBM classifier trained on the Sparkov card-fraud dataset ([`train.py`](checkout-guard/train.py)), plus a personal layer that scores a payment against the user's own purchase history. On the held-out test set ([`metrics.json`](checkout-guard/metrics.json)):

| Policy                              | Fraud stopped | Genuine payments challenged |
| ----------------------------------- | ------------- | --------------------------- |
| Kyvra 3-way (approve / ask / block) | 97.6%         | 0.36%                       |
| Approve or decline at 50%           | 90.0%         | 0% (0.04% declined)         |

ROC AUC 0.997, PR AUC 0.89. In the training script's cost model, the 3-way policy costs less than half of a plain approve/decline cut-off.

The model runs as a separate service that the platform calls with a 1,500 ms timeout. If it is slow or down, payments fall back to one-tap approval (fail closed). When the service is not connected, the platform scores with built-in rules and the Fraud & Risk page says so. See [Risk model plug-in point](#risk-model-plug-in-point).

> **Status:** v1.0.0 (test mode). Built phase by phase; see [`docs/BUILD_LOG.md`](docs/BUILD_LOG.md) and [`CHANGELOG.md`](CHANGELOG.md). Stripe runs in **test mode only**.
>
> **Live:** web app on Vercel at [agent-wallet-pi.vercel.app](https://agent-wallet-pi.vercel.app) (project `agent-wallet`, root `apps/web`). Database and Edge Functions on Supabase project `agent-wallet`.

## Design

The approved UI lives in [`design/v1/index.html`](design/v1/index.html) (see [`design/v1/README.md`](design/v1/README.md)). It is the visual source of truth for layout, colours, type, spacing and copy. Design tokens are extracted to [`packages/tokens`](packages/tokens).

## Architecture

```mermaid
flowchart LR
  subgraph Clients
    W[Web app<br/>Next.js]
    M[Mobile app<br/>Expo]
    A[AI agents]
    C[Claude / MCP clients]
  end
  subgraph Supabase
    AA[agent-api<br/>Edge Function]
    HA[human-api<br/>Edge Function]
    RS[risk-score<br/>Edge Function]
    SW[stripe-webhook]
    TR[topup-runner<br/>pg_cron]
    DB[(Postgres<br/>RLS + SECURITY DEFINER<br/>money functions)]
  end
  S[Stripe<br/>test mode]
  R[Risk model<br/>optional, remote]

  W --> HA
  W -. RLS reads .-> DB
  M --> HA
  A --> AA
  C --> AA
  AA --> RS
  HA --> RS
  RS -. optional .-> R
  AA --> DB
  HA --> DB
  HA --> S
  S --> SW --> DB
  TR --> DB
  TR --> S
```

Money moves only through `SECURITY DEFINER` Postgres functions, called by Edge Functions with the service role. Clients never write to `wallets`, `ledger_entries` or `mandates` directly.

## Tech stack

| Area       | Choice                                                                                |
| ---------- | ------------------------------------------------------------------------------------- |
| Monorepo   | pnpm 12 workspaces, Turborepo 2                                                       |
| Language   | TypeScript 5.9 (strict), see [ADR 0002](docs/decisions/0002-toolchain-adjustments.md) |
| Web        | Next.js 16 (App Router), React 19, Tailwind CSS v4                                    |
| Mobile     | Expo SDK 58, React Native 0.88, Expo Router                                           |
| Backend    | Supabase (Postgres, Auth, Realtime, Edge Functions on Deno)                           |
| Payments   | Stripe (test mode): SEPA Direct Debit, Payment Intents                                |
| Agents     | Agent REST API + MCP server (`@modelcontextprotocol/sdk`)                             |
| Validation | Zod 4                                                                                 |
| Tests      | Vitest 5, pgTAP, Deno test, Playwright, axe-core, Jest-Expo                           |
| CI         | GitHub Actions                                                                        |

Versions and the reasons for them are in [`docs/decisions/0001-stack-and-versions.md`](docs/decisions/0001-stack-and-versions.md).

## Repository layout

```
apps/
  web/        Next.js web app (later phases)
  mobile/     Expo app (later phases)
  mcp/        MCP server for agents (later phases)
packages/
  config/     shared tsconfig and ESLint configs
  core/       money, tiers, mandates, risk contract, schemas
  tokens/     design tokens (TS and CSS)
  supabase/   generated DB types and typed client factories
supabase/     migrations, Edge Functions, pgTAP tests, seed data (later phases)
design/v1/    approved design (do not edit)
docs/         architecture, API, ADRs, runbooks, build log
e2e/          Playwright tests (later phases)
```

## Prerequisites

| Tool           | Version               | Check                                                   |
| -------------- | --------------------- | ------------------------------------------------------- |
| Node.js        | 22 LTS (see `.nvmrc`) | `node -v`                                               |
| pnpm           | 9+ (repo pins 12)     | `pnpm -v`                                               |
| Git            | any recent            | `git --version`                                         |
| Docker Desktop | running               | `docker info` (needed for local Supabase, from Phase 2) |
| Supabase CLI   | latest                | `supabase --version` (from Phase 2)                     |
| Deno           | 2.x                   | `deno --version` (from Phase 4)                         |

Install pnpm with Corepack: `corepack enable && corepack prepare pnpm@latest --activate`.

## Quick start

```bash
git clone https://github.com/arshahem-maker/50-50.git
cd 50-50
pnpm install
pnpm lint && pnpm typecheck && pnpm test
```

From Phase 2 onward, also:

```bash
supabase start      # local Postgres, Auth, Studio, Edge runtime
pnpm db:reset       # apply migrations and seed data
pnpm dev            # run the apps
```

## Environment variables

Copy each `.env.example` to `.env.local` and fill it in. Never commit real values.

| Variable                                                                                                                  | Where            | Purpose                                                       | Added in       |
| ------------------------------------------------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------- | -------------- |
| `NEXT_PUBLIC_SUPABASE_URL`                                                                                                | web              | Supabase project URL                                          | Phase 6        |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`                                                                                    | web              | public client key                                             | Phase 6        |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`                                                                                      | web              | Stripe `pk_test_` key                                         | Phase 6        |
| `NEXT_PUBLIC_FUNCTIONS_URL`                                                                                               | web              | Edge Functions base URL                                       | Phase 6        |
| `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` / `EXPO_PUBLIC_FUNCTIONS_URL` / `EXPO_PUBLIC_WEB_URL` | mobile           | client config                                                 | Phase 8        |
| `AGENT_WALLET_API_URL` / `AGENT_WALLET_API_KEY`                                                                           | MCP server       | agent API access                                              | Phase 9        |
| `AGENT_WALLET_DEMO_API_KEY`                                                                                               | Vercel (server)  | demo agent key ("Buy with my agent", "Ask Claude")            | ADR 0010, 0012 |
| `DEMO_ACCOUNT_PASSWORD`                                                                                                   | Vercel (server)  | password of the public demo account (`demo@kyvra.test`)       | ADR 0012       |
| `ANTHROPIC_API_KEY`                                                                                                       | Vercel (server)  | Claude for "Ask Claude to shop" (`ANTHROPIC_MODEL` optional)  | ADR 0012       |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` / `TOPUP_RUNNER_SECRET`                                                     | Supabase secrets | server-side Stripe and cron auth                              | Phase 5        |
| `RISK_MODEL_URL` / `RISK_MODEL_TOKEN`                                                                                     | Supabase secrets | optional remote risk model                                    | Phase 4        |
| `PAYMENTS_MODE`                                                                                                           | web e2e only     | `mock` for Playwright; refused against the production project | Phase 7        |

Phase 1 has no runtime secrets.

## Scripts

| Script                              | What it does                              |
| ----------------------------------- | ----------------------------------------- |
| `pnpm dev`                          | run every app's dev server (from Phase 6) |
| `pnpm build`                        | build all packages and apps               |
| `pnpm lint`                         | ESLint with `--max-warnings 0`            |
| `pnpm typecheck`                    | `tsc --noEmit` in every package           |
| `pnpm test`                         | unit tests (Vitest)                       |
| `pnpm test:db`                      | pgTAP database tests (Phase 2)            |
| `pnpm test:functions`               | Edge Function tests (Phase 4)             |
| `pnpm test:e2e`                     | Playwright end-to-end tests (Phase 7)     |
| `pnpm format` / `pnpm format:check` | Prettier                                  |
| `pnpm gen:types`                    | regenerate Supabase types (Phase 2)       |
| `pnpm db:reset`                     | reset the local database (Phase 2)        |

To regenerate `packages/tokens/src/tokens.css` after editing `tokens.ts`: `pnpm --filter @agent-wallet/tokens gen:css`.

## Testing

- **Unit:** every package has Vitest tests. `packages/core` enforces ≥ 95% line coverage from Phase 3.
- **Database:** pgTAP tests check RLS, the money functions and the append-only ledger (Phase 2).
- **Functions:** Deno tests cover auth, idempotency, rate limits and integration flows (Phase 4).
- **End to end:** Playwright plus axe-core on every web page (Phase 7).

## Deployment

- **Web:** Vercel, project `agent-wallet`, root directory `apps/web` (Phase 10). Preview deployments on every PR.
- **Supabase:** migrations and Edge Functions deploy from CI on pushes to `main` (Phase 10).
- **Mobile:** EAS build and update profiles (Phase 10).

## Security notes

- **Test mode only.** The code refuses `sk_live_` keys. Do not add live keys to any environment.
- **Clients never write money tables.** Only `SECURITY DEFINER` functions do, and they check authorization themselves.
- **RLS on every table**, with explicit grants (required for projects created after 30 May 2026).
- **Agent API keys** are shown once and stored only as SHA-256 hashes.
- **Fail closed.** If the risk service errors or takes longer than 1.5 s, actions above the silent limit require a one-tap approval.
- **The service role key** never reaches the browser or mobile bundle. CI greps the build output for it (Phase 10).

Full threat model: `docs/security.md` (Phase 10).

## Risk model plug-in point

The risk service is `risk-score`, an Edge Function. It runs a deterministic rules stub by default. Set `RISK_MODEL_URL` and `RISK_MODEL_TOKEN` to send requests to a remote model instead. The request and response contract is in `docs/risk-contract.md` (Phase 4). A remote model that errors, times out or returns an invalid response triggers the fail-closed path.

## Contributing

- Work on a branch from `main`: `phase/NN-slug` for build phases, otherwise `feat/`, `fix/` or `docs/`.
- Use Conventional Commits.
- Open a PR. CI must be green before merge. Squash-merge and delete the branch.
- Record non-obvious decisions as ADRs in `docs/decisions/`.

## Licence

MIT. See [LICENSE](LICENSE).

## More docs

- [Architecture](docs/architecture.md) (diagrams: system, purchase flow, tier decision)
- [Agent API](docs/agent-api.md) and [OpenAPI](docs/openapi.yaml)
- [Risk contract](docs/risk-contract.md)
- [MCP server](docs/mcp.md)
- [Security](docs/security.md)
- [Runbooks](docs/runbooks/)
- [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)
- [Working notes](docs/notes/): implementation plan, money-safety audit, security audit

## Fraud & Risk

`/fraud-risk` shows how each purchase and transfer was scored: the risk service status, the decision mix, the most
common reasons, and recent checks. The page reads the signed-in user's rows directly, and the risk model is never
called from the browser. Probes (Test connection) are recorded separately and excluded from the activity figures.

Without a connected remote model, scoring uses built-in rules and the page says so. To connect the remote model,
follow [docs/runbooks/fraud-risk-checkout-guard.md](docs/runbooks/fraud-risk-checkout-guard.md).
