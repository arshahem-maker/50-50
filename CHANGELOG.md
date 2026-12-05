# Changelog

All notable changes to this project. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.0.0] - 2026-12-05

### Added

- **Monorepo:** pnpm workspaces and Turborepo, shared TypeScript and ESLint configs, CI (lint, typecheck, unit, db, functions, secrets) with branch protection.
- **Design tokens** from `design/v1`, exported as TypeScript and CSS variables, with WCAG contrast tests.
- **Database:** schema, RLS on every table, explicit grants, atomic money functions, append-only ledger, pgTAP tests and a two-session concurrency test.
- **Core domain:** integer-cent money, the tier rules, mandate compiler, risk contract and rules stub, payment-redirect detection, Zod schemas, typed errors.
- **Edge Functions:** Agent API, Human API, risk scoring with a 1.5 s fail-closed path, Stripe webhook (signature and idempotency), scheduled top-ups.
- **Stripe (test mode):** SEPA setup, Shared Payment Token purchases with a fallback, top-ups settled by webhook.
- **Web app:** login, onboarding with the SEPA Payment Element, overview, transfers, marketplace, ledger, agents, approvals (realtime), settings and kill switch.
- **Mobile app:** Expo SDK 58 shell with approvals, haptics, push registration and deep links.
- **MCP server:** seven tools for agents with idempotent money calls and plain-language blocks.
- **Security:** CSP and security headers, secret scan of the client bundle, `docs/security.md`.
- **Observability:** minimal, allowlisted product events, no-op until configured.

### Known limitations

- Stripe runs in test mode only.
- The same-key race before the request hash is written, and `ledger_entries.approval_id` linking (ADR 0006).
- Mobile tab screens are placeholders, and the mobile sign-in flow is not finished.
- Playwright end-to-end journeys and Lighthouse scores are not yet recorded.
