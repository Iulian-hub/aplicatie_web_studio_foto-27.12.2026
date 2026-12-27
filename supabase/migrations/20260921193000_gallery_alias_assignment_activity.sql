alter table public.clients
  add column if not exists gallery_alias text;

create unique index if not exists clients_gallery_alias_unique
  on public.clients (lower(gallery_alias))
  where gallery_alias is not null;

alter table public.events
  add column if not exists photographer_name text;

create table if not exists public.client_activity (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  event_id uuid references public.events(id) on delete cascade,
  album_id uuid references public.albums(id) on delete cascade,
  media_id uuid references public.media(id) on delete cascade,
  action text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists client_activity_client_created_idx
  on public.client_activity (client_id, created_at desc);

alter table public.client_activity enable row level security;

create policy "admins can read client activity"
on public.client_activity for select to authenticated
using (public.has_role(auth.uid(), 'admin'));

grant select on public.client_activity to authenticated;

create or replace function public.record_client_activity_event(
  p_client_id uuid,
  p_action text,
  p_event_id uuid default null,
  p_album_id uuid default null,
  p_media_id uuid default null,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.client_activity(client_id, event_id, album_id, media_id, action, metadata)
  values (p_client_id, p_event_id, p_album_id, p_media_id, p_action, coalesce(p_metadata, '{}'::jsonb));
$$;

revoke all on function public.record_client_activity_event(uuid, text, uuid, uuid, uuid, jsonb) from public;
revoke all on function public.record_client_activity_event(uuid, text, uuid, uuid, uuid, jsonb) from anon;
revoke all on function public.record_client_activity_event(uuid, text, uuid, uuid, uuid, jsonb) from authenticated;
grant execute on function public.record_client_activity_event(uuid, text, uuid, uuid, uuid, jsonb) to service_role;

-- Enable Realtime for the admin activity feed. The table remains protected by RLS.
alter publication supabase_realtime add table public.client_activity;
