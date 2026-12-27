-- Booking requests and studio loyalty ledger.
create table if not exists public.booking_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 120),
  email text not null check (char_length(trim(email)) between 5 and 254),
  phone text,
  service_type text not null check (char_length(trim(service_type)) between 2 and 120),
  preferred_date date,
  preferred_time text,
  message text not null default '' check (char_length(message) <= 2000),
  status text not null default 'pending' check (status in ('pending','confirmed','completed','cancelled')),
  admin_notes text not null default '',
  client_id uuid references public.clients(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists booking_requests_status_date_idx on public.booking_requests(status, preferred_date, created_at desc);
alter table public.booking_requests enable row level security;
grant insert on public.booking_requests to anon, authenticated;
grant select, update, delete on public.booking_requests to authenticated;
create policy "public can submit booking requests" on public.booking_requests for insert to anon, authenticated
  with check (status = 'pending' and client_id is null and admin_notes = '');
create policy "admins manage booking requests" on public.booking_requests for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));

create table if not exists public.loyalty_accounts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique references public.clients(id) on delete cascade,
  points_balance integer not null default 0 check (points_balance >= 0),
  lifetime_points integer not null default 0 check (lifetime_points >= 0),
  tier text not null default 'Bronze' check (tier in ('Bronze','Silver','Gold','Platinum')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.loyalty_transactions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.loyalty_accounts(id) on delete cascade,
  points_delta integer not null check (points_delta <> 0 and points_delta between -100000 and 100000),
  description text not null check (char_length(trim(description)) between 2 and 300),
  created_at timestamptz not null default now()
);
create index if not exists loyalty_transactions_account_created_idx on public.loyalty_transactions(account_id, created_at desc);
alter table public.loyalty_accounts enable row level security;
alter table public.loyalty_transactions enable row level security;
grant select, insert, update, delete on public.loyalty_accounts, public.loyalty_transactions to authenticated;
grant all on public.loyalty_accounts, public.loyalty_transactions to service_role;
create policy "admins manage loyalty accounts" on public.loyalty_accounts for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
create policy "admins manage loyalty transactions" on public.loyalty_transactions for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));

create or replace function public.apply_loyalty_transaction()
returns trigger language plpgsql security definer set search_path = public as $$
declare current_balance integer;
begin
  select points_balance into current_balance from public.loyalty_accounts where id = new.account_id for update;
  if current_balance is null then raise exception 'Loyalty account not found'; end if;
  if current_balance + new.points_delta < 0 then raise exception 'Insufficient loyalty points'; end if;
  update public.loyalty_accounts
    set points_balance = current_balance + new.points_delta,
        lifetime_points = lifetime_points + greatest(new.points_delta, 0),
        tier = case
          when lifetime_points + greatest(new.points_delta, 0) >= 1000 then 'Platinum'
          when lifetime_points + greatest(new.points_delta, 0) >= 500 then 'Gold'
          when lifetime_points + greatest(new.points_delta, 0) >= 200 then 'Silver'
          else 'Bronze' end,
        updated_at = now()
    where id = new.account_id;
  return new;
end $$;
drop trigger if exists loyalty_transaction_balance_trigger on public.loyalty_transactions;
create trigger loyalty_transaction_balance_trigger
  before insert on public.loyalty_transactions
  for each row execute function public.apply_loyalty_transaction();
