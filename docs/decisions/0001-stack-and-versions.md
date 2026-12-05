# ADR 0001 — Stack and pinned versions

- **Status:** Accepted (Phase 0)
- **Date:** 2026-12-05

## Context

`MASTER_BUILD_PROMPT.md` §2.3 requires the latest **stable** release of each core package, verified against the npm registry at build time. The prompt's expected majors were written earlier; the registry now shows newer stable majors for some packages.

## Decision

Use the latest stable release shown by `npm view <pkg> version` / `dist-tags.latest` on 2026-12-05. Exact versions are pinned when packages are added (Phase 1), not here.

| Package | Prompt expected | Latest stable (registry) | Decision |
|---|---|---|---|
| Next.js | 16.x | 16.5.0 | Use 16.5.x |
| React | 19.x | 19.3.1 | Use 19.3.x |
| Expo SDK | 58 | 58.1.1 (`expo`), `expo-router` 58.0.34 | Use SDK 58 |
| React Native | 0.88 | 0.88.1 | Use 0.88.x (via Expo SDK 58) |
| Tailwind CSS | v4 | 4.3.5 | Use 4.3.x |
| TypeScript | 5.x | **7.0.2** (`latest`); 5.9.3 is the last 5.x | Try 7.0.2 in Phase 1. If `typescript-eslint`, Next.js or Expo do not yet support TS 7, pin 5.9.x and record a follow-up ADR. |
| Vitest | 3.x+ | **5.1.2** (`latest`); 4.1.12 and 3.2.7 are older majors | Try 5.1.2 in Phase 1; fall back to 4.1.x if the plugin ecosystem lags |
| Playwright | 1.x | 1.65.2 | Use 1.65.x |
| `@supabase/supabase-js` | 2.x | 2.120.0 | Use 2.120.x |
| `@supabase/ssr` | — | 0.12.7 | Use 0.12.x |
| `stripe` (Node) | latest | 23.2.0 | Use 23.2.x |
| `@modelcontextprotocol/sdk` | latest | 1.32.2 | Use 1.32.x |
| `zod` | — | 4.6.7 | Use 4.6.x (core package's only runtime dependency) |
| Turborepo | — | 2.11.13 | Use 2.11.x |
| pnpm | 9+ | 12.26.0 | Use 12.x via `packageManager` |
| Node.js | 22 LTS | `.nvmrc` = 22 | Keep Node 22 (prompt requirement) |

## Consequences

- Any TS 7 or Vitest 5 incompatibility is a Phase 1 finding and is recorded in a new ADR, not silently downgraded.
- Major upgrades in later phases follow the same rule and get a PR note.
