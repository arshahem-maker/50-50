# ADR 0002 — Toolchain adjustments found in Phase 1

- **Status:** Accepted
- **Date:** 2026-12-05

## Context

ADR 0001 asked for the latest stable release of each tool. Installing the lint toolchain showed two incompatibilities.

## Decisions

1. **TypeScript 5.9.3, not 7.0.2.** `typescript-eslint` 8.74 declares a peer range of `typescript >=4.8.4 <6.1.0`. TypeScript 7 fails the peer check and cannot run the type-aware lint rules. Revisit when `typescript-eslint` widens its peer range. Track in the BUILD_LOG.
2. **`eslint-plugin-react` removed for now.** Version 7.37.5 declares peers up to ESLint 9.7 and fails on ESLint 10. The only rule we used (`react/jsx-key`) is not needed until the web app exists. Re-add it with a compatible version in Phase 6 (or use a newer release if one supports ESLint 10).
3. **pnpm build allowlist.** pnpm 12 blocks dependency install scripts by default. Only `esbuild` (needed by Vitest/Vite) is allowlisted in `pnpm-workspace.yaml` under `allowBuilds`.
4. **Vitest 5.1.2** is used as pinned. No issues found in Phase 1.

## Consequences

- `pnpm peers check` passes with no issues.
- Lint is type-aware for `.ts`/`.tsx` and untyped for `.js`/`.mjs` config files.
