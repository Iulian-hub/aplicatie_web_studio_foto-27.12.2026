alter table public.studio_packages
  add column if not exists estimated_cost numeric(12,2) not null default 0
    check (estimated_cost >= 0);

comment on column public.studio_packages.estimated_cost is
  'Internal estimated cost of delivering the package; admin-only.';

