-- Commercial workflow: package -> quote -> client/event -> acceptance -> payment
create sequence if not exists public.studio_quote_number_seq;

alter table public.studio_quotes
  add column if not exists quote_number integer not null default nextval('public.studio_quote_number_seq'),
  add column if not exists package_id uuid references public.studio_packages(id) on delete set null,
  add column if not exists package_name_snapshot text,
  add column if not exists deposit_amount numeric(12,2) not null default 0 check (deposit_amount >= 0),
  add column if not exists paid_amount numeric(12,2) not null default 0 check (paid_amount >= 0),
  add column if not exists payment_status text not null default 'unpaid' check (payment_status in ('unpaid','partial','paid')),
  add column if not exists vat_enabled boolean not null default false,
  add column if not exists vat_rate numeric(5,2) not null default 0 check (vat_rate >= 0 and vat_rate <= 100),
  add column if not exists vat_amount numeric(12,2) not null default 0 check (vat_amount >= 0),
  add column if not exists sent_at timestamptz,
  add column if not exists accepted_at timestamptz,
  add column if not exists rejected_at timestamptz,
  add column if not exists public_token_hash text,
  add column if not exists public_token_created_at timestamptz;

create unique index if not exists studio_quotes_number_idx on public.studio_quotes(quote_number);
create unique index if not exists studio_quotes_public_token_idx on public.studio_quotes(public_token_hash) where public_token_hash is not null;
create index if not exists studio_quotes_package_idx on public.studio_quotes(package_id);
create index if not exists studio_quotes_status_idx on public.studio_quotes(status, created_at desc);

comment on column public.studio_quotes.items is 'Immutable quote snapshot: package/services/add-ons and their prices at quote creation time.';
comment on column public.studio_quotes.package_name_snapshot is 'Package name copied into the quote so later package edits do not alter historical offers.';
comment on column public.studio_quotes.deposit_amount is 'Requested deposit amount.';
comment on column public.studio_quotes.paid_amount is 'Amount already paid.';
comment on column public.studio_quotes.public_token_hash is 'SHA-256 hash of the client-facing quote access token; raw token is never stored.';

create or replace function public.touch_studio_quote_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists studio_quotes_updated_at on public.studio_quotes;
create trigger studio_quotes_updated_at
before update on public.studio_quotes
for each row execute function public.touch_studio_quote_updated_at();
