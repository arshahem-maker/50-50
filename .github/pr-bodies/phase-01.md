## Summary

Phase 1: monorepo scaffold, shared configs, three empty-but-valid packages (`core`, `tokens`, `supabase`), CI, README, and repo hygiene files.

## What changed

- Root: `package.json` (pnpm 12.26.0, Node >=22), `pnpm-workspace.yaml`, `turbo.json` (build, lint, typecheck, test, dev), Prettier config.
- `packages/config`: shared `tsconfig.base.json` (strict, `noUncheckedIndexedAccess`), ESLint flat config (typescript-eslint strict type-checked, import-x order, react-hooks).
- `packages/core`: `CURRENCY = 'EUR'` placeholder + test. Domain logic arrives in Phase 3.
- `packages/supabase`: package identifier placeholder + test. Generated types arrive in Phase 2.
- `packages/tokens`: exact design tokens from `design/v1/index.html` as TS (`tokens.ts`), generated `tokens.css`, WCAG contrast helper, and tests. A test fails if `tokens.css` drifts from `tokens.ts`.
- `README.md` rewritten from scratch; `LICENSE` (MIT); `CODEOWNERS`; Dependabot (npm + GitHub Actions, weekly); PR template.
- `.github/workflows/ci.yml`: jobs `lint`, `typecheck`, `unit`, on pull requests and pushes to `main`, with concurrency cancellation.
- ADR 0002: TypeScript pinned to 5.9.3 and `eslint-plugin-react` removed for now (see the ADR for why).

## How it was tested

- `pnpm install --frozen-lockfile`: installed 326 packages. `pnpm peers check`: no issues.
- `pnpm lint` (`--max-warnings 0`): clean across core, tokens and supabase.
- `pnpm typecheck`: clean across all packages.
- `pnpm test`: core 1/1, supabase 1/1, tokens 17/17 (including the AA contrast checks and the tokens.css drift check).
- The CI workflow itself is verified by this PR's checks.

## Acceptance criteria

- [x] `pnpm i && pnpm build` works from a clean state. (Build is a no-op until apps exist; turbo runs it cleanly.)
- [x] README complete (quick start, env table, scripts, security notes, risk-model plug-in point).
- [ ] CI green on this PR.
- [ ] Branch protection active after merge (`lint`, `typecheck`, `unit`).

## Follow-ups

- TypeScript 7 once `typescript-eslint` supports it (ADR 0002).
- Re-add `eslint-plugin-react` in Phase 6 with a compatible version.
- Correct the BUILD_LOG Phase 0 entry from "pending" to PR #2.

---

🤖 Generated with [Claude Code](https://claude.com/claude-code)
