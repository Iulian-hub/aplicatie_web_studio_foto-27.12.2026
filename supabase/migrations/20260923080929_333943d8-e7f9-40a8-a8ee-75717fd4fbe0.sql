alter table public.clients
  add column if not exists gallery_theme text not null default 'editorial';

alter table public.clients
  drop constraint if exists clients_gallery_theme_check;

alter table public.clients
  add constraint clients_gallery_theme_check
  check (gallery_theme in ('editorial', 'minimal', 'warm', 'noir'));

comment on column public.clients.gallery_theme is
  'Visual theme used by the private client gallery.';

create table if not exists public.studio_packages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  price numeric(12,2) not null default 0 check (price >= 0),
  currency text not null default 'RON' check (currency in ('RON','EUR','USD')),
  items jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on table public.studio_packages to authenticated;
grant all on table public.studio_packages to service_role;

alter table public.studio_packages enable row level security;

revoke all on table public.studio_packages from anon;

drop policy if exists "Admins can read studio packages" on public.studio_packages;
create policy "Admins can read studio packages"
  on public.studio_packages
  for select
  to authenticated
  using (public.has_role(auth.uid(), 'admin'));

drop policy if exists "Admins can create studio packages" on public.studio_packages;
create policy "Admins can create studio packages"
  on public.studio_packages
  for insert
  to authenticated
  with check (public.has_role(auth.uid(), 'admin'));

drop policy if exists "Admins can update studio packages" on public.studio_packages;
create policy "Admins can update studio packages"
  on public.studio_packages
  for update
  to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

drop policy if exists "Admins can delete studio packages" on public.studio_packages;
create policy "Admins can delete studio packages"
  on public.studio_packages
  for delete
  to authenticated
  using (public.has_role(auth.uid(), 'admin'));

create index if not exists studio_packages_active_idx
  on public.studio_packages (active, created_at desc);

create or replace function public.touch_studio_package_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists studio_packages_updated_at on public.studio_packages;
create trigger studio_packages_updated_at
before update on public.studio_packages
for each row execute function public.touch_studio_package_updated_at();