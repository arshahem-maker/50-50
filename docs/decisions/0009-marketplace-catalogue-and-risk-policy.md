# 0009: Public marketplace catalogue, web purchases through a demo agent, per-user risk thresholds

**Status:** accepted · 2026-12-05

## Context

- The site became publicly viewable (#31), but `merchants` and `offers` were readable only by `authenticated`, so the
  live marketplace showed "Could not load offers".
- Production had no catalogue: `seed.sql` is applied locally only.
- The web marketplace could not buy anything.
- The risk thresholds (0.35 one-tap, 0.80 block) were fixed in code, so users could not tune how cautious the
  platform is.

## Decision

1. **Public catalogue.** `anon` may `select` from `merchants` and `offers` (RLS policy plus grant). No other table
   changes. pgTAP covers both the new reads and the existing denials.
2. **Demo catalogue by migration.** 25 merchants and 43 offers are inserted with `is_demo = true` and idempotent
   inserts, so production gets them through the normal deploy. They include an unverified gift-card seller and a
   prompt-injection offer for the risk demo.
3. **Per-user thresholds.** `spend_limits.risk_one_tap` (default 0.35) and `risk_block` (default 0.80), each between 0.05
   and 1, with one-tap no higher than block (check constraint plus Zod refine). `decideTier` takes optional
   `thresholds` and falls back to `THRESHOLDS`, so existing callers are unchanged. The Agent API passes the user's
   values. The Human API `PUT /policy` accepts `riskOneTap` and `riskBlock`.
4. **"Risk & autonomy" page** (`/risk`): autonomy presets that set the silent limit, sliders for the silent limit, the
   daily cap and both thresholds. Saved through `PUT /policy`.
5. **"Buy with my agent"** on the marketplace: a server action, using the server-only `AGENT_WALLET_DEMO_API_KEY`,
   creates a mandate scoped to that one offer (price cap, merchant, 10 minutes) and purchases under it through the
   Agent API. Mandates, limits, the risk model and tier rules apply exactly as for any agent. Price and merchant are
   read server-side.

## Consequences

- Anyone viewing the public site can trigger the demo agent's purchases. They are limited by that user's daily cap,
  silent limit and kill switch, and Stripe is test mode only. Remove the env var to disable the button.
- Thresholds are advisory inputs to `decideTier` only. SQL money functions do not re-check risk, as before.
- `database.types.ts` was updated by hand for the two new columns, in the generator's order.
