-- Album workflow status: Draft -> Proofing -> Approved -> Delivered
alter table public.albums
  add column if not exists status text not null default 'draft';

alter table public.albums
  drop constraint if exists albums_status_check;

alter table public.albums
  add constraint albums_status_check
  check (status in ('draft', 'proofing', 'approved', 'delivered'));

create index if not exists albums_status_idx on public.albums(status);
