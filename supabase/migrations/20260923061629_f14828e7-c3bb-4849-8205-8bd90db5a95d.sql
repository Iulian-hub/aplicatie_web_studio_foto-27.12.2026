create table if not exists public.album_feedback (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  album_id uuid not null references public.albums(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  message text not null default '',
  status text not null default 'new' check (status in ('new','read','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, album_id)
);

create index if not exists album_feedback_album_created_idx
  on public.album_feedback (album_id, created_at desc);

grant select, update on public.album_feedback to authenticated;
grant all on public.album_feedback to service_role;

alter table public.album_feedback enable row level security;

drop policy if exists "Admins can read album feedback" on public.album_feedback;
create policy "Admins can read album feedback"
  on public.album_feedback
  for select
  to authenticated
  using (public.has_role(auth.uid(), 'admin'));

drop policy if exists "Admins can update album feedback" on public.album_feedback;
create policy "Admins can update album feedback"
  on public.album_feedback
  for update
  to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

create or replace function public.record_album_feedback(
  p_client_id uuid,
  p_event_id uuid,
  p_album_id uuid,
  p_rating smallint,
  p_message text
)
returns public.album_feedback
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.album_feedback;
begin
  if p_rating < 1 or p_rating > 5 then
    raise exception 'Rating must be between 1 and 5';
  end if;

  insert into public.album_feedback (client_id, event_id, album_id, rating, message, status)
  values (p_client_id, p_event_id, p_album_id, p_rating, coalesce(p_message, ''), 'new')
  on conflict (client_id, album_id)
  do update set
    event_id = excluded.event_id,
    rating = excluded.rating,
    message = excluded.message,
    status = 'new',
    updated_at = now()
  returning * into result;

  return result;
end;
$$;

revoke all on function public.record_album_feedback(uuid, uuid, uuid, smallint, text) from public, anon, authenticated;