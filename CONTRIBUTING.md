# Contributing

1. Branch from `main`: `phase/NN-slug` for build phases, otherwise `feat/`, `fix/` or `docs/`.
2. Run `pnpm lint && pnpm typecheck && pnpm test` before you push. For database work also run `supabase test db`.
3. Use Conventional Commits.
4. Open a PR. Required checks (`lint`, `typecheck`, `unit`) must pass before merge. Squash-merge and delete the branch.
5. Record non-obvious decisions as ADRs in `docs/decisions/`.
6. Never commit secrets. Test keys live in git-ignored `.env.local` and in Supabase or GitHub secrets. Live keys are refused.
