-- Per-client resource accounting and quota enforcement.
-- Storage is measured from the media objects managed by the application.
-- Download bytes are "authorized for download" because the browser receives
-- direct signed Storage URLs; the server cannot observe the final transferred bytes.

alter table public.clients
  add column if not exists storage_limit_bytes bigint not null default 21474836480,
  add column if not exists photo_limit integer not null default 2000,
  add column if not exists download_limit_bytes bigint not null default 53687091200;

alter table public.media
  add column if not exists original_size_bytes bigint not null default 0,
  add column if not exists preview_size_bytes bigint not null default 0,
  add column if not exists thumbnail_size_bytes bigint not null default 0;

-- Backfill sizes for existing media from Supabase Storage metadata.
update public.media m
set
  original_size_bytes = coalesce((
    select (o.metadata->>'size')::bigint
    from storage.objects o
    where o.bucket_id = 'media' and o.name = m.original_file_path
  ), 0),
  preview_size_bytes = coalesce((
    select (o.metadata->>'size')::bigint
    from storage.objects o
    where o.bucket_id = 'media' and o.name = m.preview_file_path
  ), 0),
  thumbnail_size_bytes = coalesce((
    select (o.metadata->>'size')::bigint
    from storage.objects o
    where o.bucket_id = 'media' and o.name = m.thumbnail_file_path
  ), 0);

create table if not exists public.client_usage (
  client_id uuid primary key references public.clients(id) on delete cascade,
  storage_bytes bigint not null default 0,
  photo_count integer not null default 0,
  download_bytes bigint not null default 0,
  download_count bigint not null default 0,
  request_count bigint not null default 0,
  signed_url_count bigint not null default 0,
  last_activity_at timestamptz,
  updated_at timestamptz not null default now()
);

grant select on public.client_usage to authenticated;
grant all on public.client_usage to service_role;
alter table public.client_usage enable row level security;

drop policy if exists "admins read client usage" on public.client_usage;
create policy "admins read client usage" on public.client_usage
  for select to authenticated
  using (public.has_role(auth.uid(), 'admin'));

insert into public.client_usage (client_id, storage_bytes, photo_count)
select
  c.id,
  coalesce(sum(m.original_size_bytes + m.preview_size_bytes + m.thumbnail_size_bytes), 0)::bigint,
  count(m.id)::integer
from public.clients c
left join public.events e on e.client_id = c.id
left join public.albums a on a.event_id = e.id
left join public.media m on m.album_id = a.id
group by c.id
on conflict (client_id) do update
set
  storage_bytes = excluded.storage_bytes,
  photo_count = excluded.photo_count,
  updated_at = now();

create or replace function public.ensure_client_usage(p_client_id uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.client_usage (client_id)
  values (p_client_id)
  on conflict (client_id) do nothing;
$$;

revoke all on function public.ensure_client_usage(uuid) from public, anon, authenticated;
grant execute on function public.ensure_client_usage(uuid) to service_role;

create or replace function public.sync_client_usage_from_media()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  old_client_id uuid;
  new_client_id uuid;
  old_bytes bigint;
  new_bytes bigint;
begin
  if tg_op in ('DELETE', 'UPDATE') then
    select e.client_id
      into old_client_id
      from public.albums a
      join public.events e on e.id = a.event_id
      where a.id = old.album_id;

    old_bytes := coalesce(old.original_size_bytes, 0)
      + coalesce(old.preview_size_bytes, 0)
      + coalesce(old.thumbnail_size_bytes, 0);

    perform public.ensure_client_usage(old_client_id);

    update public.client_usage
    set
      storage_bytes = greatest(0, storage_bytes - old_bytes),
      photo_count = greatest(0, photo_count - 1),
      updated_at = now()
    where client_id = old_client_id;
  end if;

  if tg_op in ('INSERT', 'UPDATE') then
    select e.client_id
      into new_client_id
      from public.albums a
      join public.events e on e.id = a.event_id
      where a.id = new.album_id;

    new_bytes := coalesce(new.original_size_bytes, 0)
      + coalesce(new.preview_size_bytes, 0)
      + coalesce(new.thumbnail_size_bytes, 0);

    perform public.ensure_client_usage(new_client_id);

    update public.client_usage
    set
      storage_bytes = storage_bytes + new_bytes,
      photo_count = photo_count + 1,
      updated_at = now()
    where client_id = new_client_id;
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists media_client_usage_trigger on public.media;
create trigger media_client_usage_trigger
after insert or delete or update of album_id, original_size_bytes, preview_size_bytes, thumbnail_size_bytes
on public.media
for each row execute function public.sync_client_usage_from_media();

create table if not exists public.client_upload_reservations (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  bytes bigint not null check (bytes > 0),
  photos integer not null default 1 check (photos > 0),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 minutes')
);

grant all on public.client_upload_reservations to service_role;
alter table public.client_upload_reservations enable row level security;

create or replace function public.reserve_client_upload(
  p_client_id uuid,
  p_bytes bigint,
  p_photos integer default 1
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  usage_row public.client_usage%rowtype;
  client_row public.clients%rowtype;
  reserved_bytes bigint;
  reserved_photos integer;
  reservation_id uuid;
begin
  if p_bytes <= 0 or p_photos <= 0 then
    raise exception 'Invalid upload reservation';
  end if;

  perform public.ensure_client_usage(p_client_id);

  select *
    into client_row
    from public.clients
    where id = p_client_id;

  if not found then
    raise exception 'Client not found';
  end if;

  select *
    into usage_row
    from public.client_usage
    where client_id = p_client_id
    for update;

  delete from public.client_upload_reservations
  where client_id = p_client_id
    and expires_at <= now();

  select
    coalesce(sum(bytes), 0),
    coalesce(sum(photos), 0)
    into reserved_bytes, reserved_photos
    from public.client_upload_reservations
    where client_id = p_client_id;

  if usage_row.storage_bytes + reserved_bytes + p_bytes > client_row.storage_limit_bytes then
    raise exception 'Storage quota exceeded';
  end if;

  if usage_row.photo_count + reserved_photos + p_photos > client_row.photo_limit then
    raise exception 'Photo quota exceeded';
  end if;

  insert into public.client_upload_reservations (client_id, bytes, photos)
  values (p_client_id, p_bytes, p_photos)
  returning id into reservation_id;

  return reservation_id;
end;
$$;

revoke all on function public.reserve_client_upload(uuid, bigint, integer) from public, anon, authenticated;
grant execute on function public.reserve_client_upload(uuid, bigint, integer) to service_role;

create or replace function public.release_client_upload_reservation(p_reservation_id uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  delete from public.client_upload_reservations where id = p_reservation_id;
$$;

revoke all on function public.release_client_upload_reservation(uuid) from public, anon, authenticated;
grant execute on function public.release_client_upload_reservation(uuid) to service_role;

create index if not exists client_upload_reservations_client_idx
  on public.client_upload_reservations(client_id, expires_at);

create index if not exists media_client_usage_album_idx
  on public.media(album_id);

-- Keep usage rows synchronized when clients are created.
create or replace function public.create_client_usage_row()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.client_usage (client_id)
  values (new.id)
  on conflict (client_id) do nothing;
  return new;
end;
$$;

drop trigger if exists client_usage_on_client_insert on public.clients;
create trigger client_usage_on_client_insert
after insert on public.clients
for each row execute function public.create_client_usage_row();


create or replace function public.record_client_activity(
  p_client_id uuid,
  p_requests bigint default 0,
  p_signed_urls bigint default 0
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.ensure_client_usage(p_client_id);
  update public.client_usage
  set
    request_count = request_count + greatest(p_requests, 0),
    signed_url_count = signed_url_count + greatest(p_signed_urls, 0),
    last_activity_at = now(),
    updated_at = now()
  where client_id = p_client_id;
end;
$$;

revoke all on function public.record_client_activity(uuid, bigint, bigint) from public, anon, authenticated;
grant execute on function public.record_client_activity(uuid, bigint, bigint) to service_role;

create or replace function public.record_client_download(
  p_client_id uuid,
  p_bytes bigint,
  p_downloads bigint default 1
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  usage_row public.client_usage%rowtype;
  client_row public.clients%rowtype;
begin
  if p_bytes < 0 or p_downloads < 0 then
    raise exception 'Invalid download usage';
  end if;

  perform public.ensure_client_usage(p_client_id);

  select *
    into usage_row
    from public.client_usage
    where client_id = p_client_id
    for update;

  select *
    into client_row
    from public.clients
    where id = p_client_id;

  if not found then
    raise exception 'Client not found';
  end if;

  if usage_row.download_bytes + p_bytes > client_row.download_limit_bytes then
    raise exception 'Download quota exceeded';
  end if;

  update public.client_usage
  set
    download_bytes = download_bytes + p_bytes,
    download_count = download_count + p_downloads,
    last_activity_at = now(),
    updated_at = now()
  where client_id = p_client_id;
end;
$$;

revoke all on function public.record_client_download(uuid, bigint, bigint) from public, anon, authenticated;
grant execute on function public.record_client_download(uuid, bigint, bigint) to service_role;

alter table public.clients
  drop constraint if exists clients_storage_limit_positive,
  drop constraint if exists clients_photo_limit_positive,
  drop constraint if exists clients_download_limit_positive;

alter table public.clients
  add constraint clients_storage_limit_positive check (storage_limit_bytes > 0),
  add constraint clients_photo_limit_positive check (photo_limit > 0),
  add constraint clients_download_limit_positive check (download_limit_bytes > 0);

alter table public.media
  drop constraint if exists media_resource_sizes_nonnegative;

alter table public.media
  add constraint media_resource_sizes_nonnegative check (
    original_size_bytes >= 0
    and preview_size_bytes >= 0
    and thumbnail_size_bytes >= 0
  );
