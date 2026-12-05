-- Extensions and core tables (MASTER_BUILD_PROMPT §3.3).
create extension if not exists citext with schema extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema extensions;

-- profiles: one per auth user
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  handle citext not null unique constraint profiles_handle_format check (handle::text ~ '^[a-z0-9._-]{3,30}$'),
  display_name text,
  risk_tier text not null default 'B' check (risk_tier in ('A', 'B', 'C')),
  onboarded boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.funding_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  stripe_customer_id text,
  stripe_payment_method_id text,
  iban_last4 char(4),
  mandate_status text not null default 'pending' check (mandate_status in ('pending', 'active', 'inactive')),
  created_at timestamptz not null default now()
);
create unique index funding_sources_one_active_per_user on public.funding_sources (user_id) where mandate_status = 'active';

create table public.wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  balance_cents bigint not null default 0 check (balance_cents >= 0),
  pending_cents bigint not null default 0 check (pending_cents >= 0),
  currency char(3) not null default 'EUR' check (currency = 'EUR'),
  created_at timestamptz not null default now()
);

create table public.topup_policies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  mode text not null default 'auto' check (mode in ('auto', 'weekly', 'manual')),
  threshold_cents bigint not null default 10000 check (threshold_cents >= 0),
  amount_cents bigint not null default 20000 check (amount_cents > 0),
  max_per_day int not null default 1 check (max_per_day >= 0),
  unsettled_cap_cents bigint not null default 30000 check (unsettled_cap_cents >= 0),
  weekday int check (weekday between 0 and 6),
  created_at timestamptz not null default now()
);

create table public.spend_limits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  daily_cap_cents bigint not null default 25000 check (daily_cap_cents >= 0),
  silent_cap_cents bigint not null default 5000 check (silent_cap_cents >= 0),
  paused boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.agents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  status text not null default 'active' check (status in ('active', 'revoked')),
  last_seen_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.agent_keys (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agents (id) on delete cascade,
  prefix text not null unique,
  key_hash text not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.counterparties (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  target_user_id uuid not null references public.profiles (id) on delete cascade,
  trust text not null default 'new' check (trust in ('trusted', 'known', 'new')),
  silent_limit_cents bigint check (silent_limit_cents >= 0),
  transfer_count int not null default 0 check (transfer_count >= 0),
  created_at timestamptz not null default now(),
  unique (owner_id, target_user_id),
  check (owner_id <> target_user_id)
);

create table public.merchants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null,
  verified boolean not null default false,
  trust_score numeric(3, 2) not null default 0 check (trust_score between 0 and 1),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  title text not null,
  description text not null default '',
  price_cents bigint not null check (price_cents > 0),
  items jsonb not null default '[]'::jsonb,
  intent_tags text[] not null default '{}',
  active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create index offers_intent_tags_gin on public.offers using gin (intent_tags);

create table public.mandates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  agent_id uuid not null references public.agents (id) on delete cascade,
  intent_text text not null,
  max_cents bigint not null check (max_cents > 0),
  merchant_id uuid references public.merchants (id),
  category text,
  expires_at timestamptz not null,
  single_use boolean not null default true,
  status text not null default 'active' check (status in ('active', 'used', 'expired', 'revoked')),
  stripe_token_id text,
  created_at timestamptz not null default now()
);

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  agent_id uuid not null references public.agents (id) on delete cascade,
  action jsonb not null,
  reason_codes text[] not null default '{}',
  risk_score numeric(4, 3) check (risk_score between 0 and 1),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'expired')),
  expires_at timestamptz not null default now() + interval '10 minutes',
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  agent_id uuid references public.agents (id),
  kind text not null check (kind in ('purchase', 'transfer_out', 'transfer_in', 'topup', 'refund')),
  amount_cents bigint not null check (amount_cents <> 0),
  counterparty_label text not null default '',
  mandate_id uuid references public.mandates (id),
  approval_id uuid references public.approvals (id),
  request_text text not null default '',
  risk_score numeric(4, 3) check (risk_score between 0 and 1),
  reason_codes text[] not null default '{}',
  decision text not null check (decision in ('silent', 'one_tap', 'blocked', 'policy')),
  status text not null default 'settled' check (status in ('pending', 'settled', 'failed')),
  stripe_ref text,
  created_at timestamptz not null default now(),
  check (
    (kind in ('purchase', 'transfer_out') and amount_cents < 0)
    or (kind in ('transfer_in', 'topup', 'refund') and amount_cents > 0)
  )
);
create index ledger_entries_user_created on public.ledger_entries (user_id, created_at desc);
create unique index ledger_entries_stripe_ref on public.ledger_entries (stripe_ref) where stripe_ref is not null;

create table public.idempotency_keys (
  key text primary key,
  agent_id uuid references public.agents (id) on delete cascade,
  response jsonb not null,
  created_at timestamptz not null default now()
);
