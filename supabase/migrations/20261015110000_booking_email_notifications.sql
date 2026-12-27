-- Transactional email outbox for booking lifecycle notifications.
-- Delivery is performed by the Supabase Edge Function via a Database Webhook.
create table if not exists public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  event_key text not null unique,
  event_type text not null check (event_type in ('booking_received','booking_confirmed','booking_updated','booking_cancelled','booking_completed')),
  recipient_email text not null check (char_length(trim(recipient_email)) between 5 and 254),
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','processing','sent','failed')),
  attempts integer not null default 0 check (attempts >= 0),
  provider_message_id text,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists notification_outbox_pending_idx
  on public.notification_outbox(status, created_at) where status in ('pending','failed');
alter table public.notification_outbox enable row level security;
revoke all on public.notification_outbox from anon, authenticated;
grant all on public.notification_outbox to service_role;

create or replace function public.enqueue_booking_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  event_name text;
begin
  if tg_op = 'INSERT' then
    event_name := 'booking_received';
  elsif new.status is distinct from old.status then
    event_name := case new.status
      when 'confirmed' then 'booking_confirmed'
      when 'cancelled' then 'booking_cancelled'
      when 'completed' then 'booking_completed'
      else 'booking_updated'
    end;
  else
    return new;
  end if;

  insert into public.notification_outbox(event_key, event_type, recipient_email, payload)
  values (
    'booking:' || new.id::text || ':' || event_name || ':' ||
      case when tg_op = 'INSERT' then 'created' else gen_random_uuid()::text end,
    event_name,
    lower(trim(new.email)),
    jsonb_build_object(
      'booking_id', new.id,
      'name', new.name,
      'email', lower(trim(new.email)),
      'service_type', new.service_type,
      'preferred_date', new.preferred_date,
      'preferred_time', new.preferred_time,
      'status', new.status
    )
  )
  on conflict (event_key) do nothing;
  return new;
end;
$$;

drop trigger if exists booking_email_insert_trigger on public.booking_requests;
create trigger booking_email_insert_trigger
  after insert on public.booking_requests
  for each row execute function public.enqueue_booking_email();

drop trigger if exists booking_email_status_trigger on public.booking_requests;
create trigger booking_email_status_trigger
  after update of status on public.booking_requests
  for each row when (old.status is distinct from new.status)
  execute function public.enqueue_booking_email();
