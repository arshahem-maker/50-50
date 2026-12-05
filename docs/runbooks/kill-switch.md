# Runbook: use the kill switch

**When:** an agent is misbehaving, or you want to stop all spending now.

1. In the web app, open **Settings → Kill switch → Pause all agents**, then confirm.
2. This pauses spending for the account and revokes active mandates. Every agent call then returns 403 `KILL_SWITCH`.
3. To also revoke agent keys, call the Human API `POST /kill-switch` with `{"revokeKeys": true}`.
4. Resuming is a deliberate step. Do not resume until you have reviewed the ledger.
