-- Store a hash of the request body with each idempotency key, so a replay with a different body
-- can be rejected with 409 (MASTER §3.6). Written by the Edge Function after the money function succeeds.
alter table public.idempotency_keys add column request_hash text;
