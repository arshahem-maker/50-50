# 0010. Fraud & Risk section: per-check audit, Edge Function recording, Supabase reads

- Status: proposed (completed in Phase 5)

## Context

The risk model (checkout-guard) returns a score and reason codes for every purchase and transfer. Until now
the database kept only the final score and reasons on approvals and ledger rows. It did not keep the model
version, the source (remote, rules stub or fail-closed), or the latency. The web app could not show any of it honestly.

## Decision

To be finalised in Phase 5. Intended: Edge Functions record one row per evaluation through a service-role
function; the browser reads only its own rows through RLS and the Human API; checkout-guard is never called from the browser.

## Consequences

To be finalised in Phase 5.
