create table if not exists public.studio_quotes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients(id) on delete set null,
  event_id uuid references public.events(id) on delete set null,
  title text not null,
  status text not null default 'draft' check (status in ('draft','sent','accepted','rejected','expired')),
  currency text not null default 'RON' check (currency in ('RON','EUR','USD')),
  subtotal numeric(12,2) not null default 0 check (subtotal >= 0),
  discount_type text not null default 'fixed' check (discount_type in ('fixed','percent')),
  discount_value numeric(12,2) not null default 0 check (discount_value >= 0),
  total numeric(12,2) not null default 0 check (total >= 0),
  valid_until date,
  notes text not null default '',
  items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.studio_quotes enable row level security;
revoke all on table public.studio_quotes from anon, authenticated;
grant select, insert, update, delete on table public.studio_quotes to authenticated;

drop policy if exists "Admins can read studio quotes" on public.studio_quotes;
create policy "Admins can read studio quotes" on public.studio_quotes for select to authenticated using (public.has_role(auth.uid(), 'admin'));
drop policy if exists "Admins can create studio quotes" on public.studio_quotes;
create policy "Admins can create studio quotes" on public.studio_quotes for insert to authenticated with check (public.has_role(auth.uid(), 'admin'));
drop policy if exists "Admins can update studio quotes" on public.studio_quotes;
create policy "Admins can update studio quotes" on public.studio_quotes for update to authenticated using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
drop policy if exists "Admins can delete studio quotes" on public.studio_quotes;
create policy "Admins can delete studio quotes" on public.studio_quotes for delete to authenticated using (public.has_role(auth.uid(), 'admin'));

create index if not exists studio_quotes_client_idx on public.studio_quotes(client_id, created_at desc);
create index if not exists studio_quotes_event_idx on public.studio_quotes(event_id, created_at desc);

create or replace function public.touch_studio_quote_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end;
$$;
drop trigger if exists studio_quotes_updated_at on public.studio_quotes;
create trigger studio_quotes_updated_at before update on public.studio_quotes
for each row execute function public.touch_studio_quote_updated_at();
