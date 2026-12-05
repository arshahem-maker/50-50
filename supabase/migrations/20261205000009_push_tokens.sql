-- Expo push tokens for the mobile app (MASTER §3.10). A user owns their own tokens; clients may register and
-- remove only their own rows. The Human API sends pushes with the service role.
create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  token text not null unique check (token like 'ExponentPushToken[%]' or token like 'ExpoPushToken[%]'),
  platform text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;
create policy push_tokens_own on public.push_tokens for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, delete on public.push_tokens to authenticated;
