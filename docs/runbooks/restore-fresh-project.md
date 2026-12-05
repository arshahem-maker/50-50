# Runbook: restore into a fresh Supabase project

1. Create a project in the same organization (free plan: two active projects maximum).
2. Link and push the schema: `supabase link --project-ref <new-ref>` then `supabase db push`.
3. Deploy functions: `supabase functions deploy agent-api human-api stripe-webhook topup-runner risk-score --project-ref <new-ref>`.
4. Set secrets from the password manager: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `TOPUP_RUNNER_SECRET`.
5. Recreate the top-up schedule: store the runner secret in Vault and create the `pg_cron` job (see migration `…000008` notes).
6. Point the web app's environment variables at the new project and redeploy.
7. Re-register the Stripe webhook endpoint for the new function URL.
8. Verify with the demo script (`scripts/demo-agent.ts`) using a new test key.
