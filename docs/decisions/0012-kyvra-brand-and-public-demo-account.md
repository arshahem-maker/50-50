# 0012: Kyvra brand, public demo account and "Ask Claude to shop"

**Status:** accepted · 2026-12-05

## Context

- The team presents the product as **Kyvra** (from the Greek _kyrios_, power and authority) with a light palette:
  Deep Olive `#142D2A`, Sage `#A7B89A`, Warm Limestone `#EAE5D9`, Terracotta `#B9755B`, Olive Mist `#D5DCCB`,
  Charcoal `#292E2B`. This replaces the dark-only design/v1 look on the web app.
- Visitors and judges need a working demo without signing up or connecting a bank. The web app had no sign-in.
- The demo should show Claude shopping through the platform's checks, not only a "Buy" button.

## Decision

1. **Theme by tokens.** `globals.css` keeps the design/v1 token names and semantic roles and swaps their values for
   the Kyvra palette (light). Text tones are darkened variants so body text meets WCAG AA 4.5:1 on `bg`, `panel`
   and `panel2`; raw brand colours are added as `olive`, `sage`, `limestone`, `terracotta`, `mist`, `charcoal`.
   The sidebar re-scopes the tokens to Deep Olive with CSS, so the shell markup is unchanged. `design/v1/index.html`
   is not edited; mobile (`packages/tokens`) is unchanged for now.
2. **Landing page at `/`.** Signed-out visitors see the Kyvra page; signed-in users are redirected to `/overview`,
   so the sidebar's Overview link (`/`) keeps working.
3. **Public demo account by migration.** `demo@kyvra.test`: onboarded, a test SEPA funding source (no Stripe
   objects), manual top-ups, silent €50 / daily €600, €1,000 of test money via `wallet_topup_pending` +
   `wallet_topup_settle` (shows in the ledger), and an agent "Kyvra shopper" with a key. Only a bcrypt hash of the
   password and a SHA-256 hash of the key are committed. The plaintext values are server-only Vercel env vars
   (`DEMO_ACCOUNT_PASSWORD`, `AGENT_WALLET_DEMO_API_KEY`). "Try the live demo" is a server action that signs in
   with them; the password never reaches the browser.
4. **Ask Claude to shop.** A server action turns the human's request and budget into a mandate (via the Agent API,
   with the demo agent key), then runs a Claude tool loop (`search_marketplace`, `buy_offer`). Purchases go through
   `/v1/purchases`, so limits, mandate, risk model and tiers apply. Claude hears only `paid`,
   `waiting_for_human_approval` or `not_completed`; the human sees reasons. Max 3 purchases and 8 turns per
   request. `ANTHROPIC_API_KEY` (and optional `ANTHROPIC_MODEL`) are server-only.
5. **Purchases need a session.** "Buy with my agent" and "Ask Claude" refuse anonymous callers.

## Consequences

- Anyone with the link can use the demo account; it holds only test money. After the event: rotate or unset
  `DEMO_ACCOUNT_PASSWORD`, revoke the demo agent key, and consider rate limits on the Claude action (API cost).
- Demo users can pause spending or revoke the demo agent from the UI; re-enable from Settings or re-run the
  migration block.
- If a project refuses writes to `auth.users` from migrations, the block logs a notice and skips; create the user in
  the dashboard with the same email and re-run the block.
