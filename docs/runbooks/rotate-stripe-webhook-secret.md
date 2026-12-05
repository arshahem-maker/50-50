# Runbook: rotate the Stripe webhook secret

1. In the Stripe test dashboard, open the webhook endpoint and roll the signing secret.
2. Store the new value: `supabase secrets set STRIPE_WEBHOOK_SECRET=<new> --project-ref <ref>`.
3. Redeploy `stripe-webhook` if the platform requires it.
4. Send a test event from the dashboard. It must return 200. Verify with a bad signature, which must return 401.
5. Update `.env.local` (git-ignored) so local work uses the same value.
