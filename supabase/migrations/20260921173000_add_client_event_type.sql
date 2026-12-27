alter table public.clients
  add column if not exists event_type text;

comment on column public.clients.event_type is
  'Type of event associated with the private client gallery, e.g. Wedding, Baptism, Birthday.';
