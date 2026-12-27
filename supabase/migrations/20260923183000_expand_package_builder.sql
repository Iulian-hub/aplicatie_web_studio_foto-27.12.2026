alter table public.studio_packages
  add column if not exists category text not null default 'Photography',
  add column if not exists duration_hours numeric(6,2) not null default 0 check (duration_hours >= 0),
  add column if not exists delivery_days integer not null default 0 check (delivery_days >= 0),
  add column if not exists included_photos integer not null default 0 check (included_photos >= 0),
  add column if not exists revision_rounds integer not null default 0 check (revision_rounds >= 0),
  add column if not exists notes text not null default '';

comment on column public.studio_packages.category is 'Package category such as Photography, Video, Wedding or Event.';
comment on column public.studio_packages.duration_hours is 'Included shooting/service duration in hours.';
comment on column public.studio_packages.delivery_days is 'Target delivery time in calendar days.';
comment on column public.studio_packages.included_photos is 'Number of edited photos included in the package.';
comment on column public.studio_packages.revision_rounds is 'Number of included revision rounds.';
comment on column public.studio_packages.notes is 'Internal studio notes; not necessarily client-facing.';