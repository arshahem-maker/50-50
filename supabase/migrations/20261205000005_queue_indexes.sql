-- Partial indexes for the one-tap approval queue and active mandate lookups.
create index approvals_pending_by_user on public.approvals (user_id, expires_at) where status = 'pending';
create index mandates_active_by_user on public.mandates (user_id) where status = 'active';
