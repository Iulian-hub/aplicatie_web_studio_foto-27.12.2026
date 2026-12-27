create table if not exists public.studio_quote_payments (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.studio_quotes(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  payment_date date not null default current_date,
  method text not null default 'transfer' check (method in ('cash','transfer','card','other')),
  reference text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

alter table public.studio_quote_payments enable row level security;
revoke all on table public.studio_quote_payments from anon, authenticated;
grant select, insert, update, delete on table public.studio_quote_payments to authenticated;

drop policy if exists "Admins can read quote payments" on public.studio_quote_payments;
create policy "Admins can read quote payments" on public.studio_quote_payments
for select to authenticated using (public.has_role(auth.uid(), 'admin'));
drop policy if exists "Admins can create quote payments" on public.studio_quote_payments;
create policy "Admins can create quote payments" on public.studio_quote_payments
for insert to authenticated with check (public.has_role(auth.uid(), 'admin'));
drop policy if exists "Admins can update quote payments" on public.studio_quote_payments;
create policy "Admins can update quote payments" on public.studio_quote_payments
for update to authenticated using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
drop policy if exists "Admins can delete quote payments" on public.studio_quote_payments;
create policy "Admins can delete quote payments" on public.studio_quote_payments
for delete to authenticated using (public.has_role(auth.uid(), 'admin'));

create index if not exists studio_quote_payments_quote_idx
  on public.studio_quote_payments(quote_id, payment_date desc);
