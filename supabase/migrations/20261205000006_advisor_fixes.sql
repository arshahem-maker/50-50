-- Fixes from the Supabase security and performance advisors.

-- WARN: pin the search_path on the ledger guard trigger function.
alter function public.ledger_guard() set search_path = public;

-- INFO: covering indexes for foreign keys (used by joins and ON DELETE checks).
create index agent_keys_agent_id_idx on public.agent_keys (agent_id);
create index agents_owner_id_idx on public.agents (owner_id);
create index approvals_agent_id_idx on public.approvals (agent_id);
create index counterparties_target_user_id_idx on public.counterparties (target_user_id);
create index idempotency_keys_agent_id_idx on public.idempotency_keys (agent_id);
create index ledger_entries_agent_id_idx on public.ledger_entries (agent_id);
create index ledger_entries_approval_id_idx on public.ledger_entries (approval_id);
create index ledger_entries_mandate_id_idx on public.ledger_entries (mandate_id);
create index mandates_agent_id_idx on public.mandates (agent_id);
create index mandates_merchant_id_idx on public.mandates (merchant_id);
create index offers_merchant_id_idx on public.offers (merchant_id);
