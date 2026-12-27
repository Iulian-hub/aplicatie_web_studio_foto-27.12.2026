-- Portfolio entries are private to the server/admin API. Public visitors only
-- receive published rows through the server function, never direct table access.
create table if not exists public.portfolio_items (
  id uuid primary key default gen_random_uuid(),
  media_id uuid not null unique references public.media(id) on delete cascade,
  title text not null default '',
  category text not null default 'Fotografie',
  description text not null default '',
  sort_order integer not null default 0,
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists portfolio_items_public_order_idx
  on public.portfolio_items (published, sort_order, created_at desc);

alter table public.portfolio_items enable row level security;
-- Intentionally no anon/authenticated policies: all access is mediated by
-- server functions, which verify the admin role and use the service-role client.
