-- Editorial portfolio foundation: normalized categories and persistent work batches.
-- Existing portfolio rows are migrated in place;
-- media files are never copied or moved.

create table if not exists public.portfolio_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text not null default '',
  cover_portfolio_item_id uuid null,
  seo_title text not null default '',
  seo_description text not null default '',
  sort_order integer not null default 0,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint portfolio_categories_name_not_blank check (length(btrim(name)) > 0),
  constraint portfolio_categories_slug_not_blank check (length(btrim(slug)) > 0)
);

-- Preserve every distinct legacy category value, including values that normalize
-- to the same base slug (those receive a deterministic hash suffix).
with legacy_names as (
  select distinct coalesce(nullif(btrim(category), ''), 'Fotografie') as name
  from public.portfolio_items
),
normalized as (
  select name,
    trim(both '-' from regexp_replace(
      lower(translate(name,
        'ăâîșțĂÂÎȘȚ',
        'aaistAAIST'
      )),
      '[^a-z0-9]+', '-', 'g'
    )) as base_slug
  from legacy_names
),
ranked as (
  select name, coalesce(nullif(base_slug, ''), 'categorie') as base_slug,
    count(*) over (partition by coalesce(nullif(base_slug, ''), 'categorie')) as slug_count
  from normalized
)
insert into public.portfolio_categories (name, slug, sort_order, is_active)
select name,
  case when slug_count = 1 then base_slug else base_slug || '-' || substr(md5(name), 1, 6) end,
  row_number() over (order by name) - 1,
  true
from ranked
on conflict (slug) do nothing;

alter table public.portfolio_items
  add column if not exists category_id uuid;

update public.portfolio_items p
set category_id = c.id
from public.portfolio_categories c
where c.name = coalesce(nullif(btrim(p.category), ''), 'Fotografie')
  and p.category_id is null;

-- Defensive fallback for unexpected legacy rows.
insert into public.portfolio_categories (name, slug, is_active)
select distinct 'Fotografie', 'fotografie', true
where exists (select 1 from public.portfolio_items where category_id is null)
on conflict (slug) do nothing;

update public.portfolio_items
set category_id = (select id from public.portfolio_categories where slug = 'fotografie')
where category_id is null;

alter table public.portfolio_items
  alter column category_id set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'portfolio_items_category_id_fkey'
  ) then
    alter table public.portfolio_items
      add constraint portfolio_items_category_id_fkey
      foreign key (category_id) references public.portfolio_categories(id)
      on delete restrict;
  end if;
end $$;

do $$
begin
  if exists (
    select 1 from public.portfolio_items
    group by media_id having count(*) > 1
  ) then
    raise exception 'Portofoliul conține fotografii duplicate. Rezolvă duplicatele înainte de migrarea categoriilor.'
      using errcode = '23505';
  end if;
end $$;

create unique index if not exists portfolio_items_media_id_uidx
  on public.portfolio_items (media_id);

create index if not exists portfolio_items_category_order_idx
  on public.portfolio_items (category_id, sort_order, created_at desc);

-- The cover points to a portfolio entry, not an arbitrary media object.
-- The FK is added after category_id to resolve the intentional relationship cycle.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'portfolio_categories_cover_item_fkey'
  ) then
    alter table public.portfolio_categories
      add constraint portfolio_categories_cover_item_fkey
      foreign key (cover_portfolio_item_id) references public.portfolio_items(id)
      on delete set null;
  end if;
end $$;

create or replace function public.clear_invalid_portfolio_category_covers()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.portfolio_categories where cover_portfolio_item_id = old.id) then
      raise exception 'Alege o altă copertă înainte de eliminarea acestei fotografii.'
        using errcode = '23514';
    end if;
    return old;
  end if;

  if (new.published is distinct from true or new.category_id is distinct from old.category_id)
     and exists (select 1 from public.portfolio_categories where cover_portfolio_item_id = old.id) then
    raise exception 'Alege o altă copertă înainte de a retrage sau muta fotografia de copertă.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists portfolio_items_clear_invalid_covers on public.portfolio_items;
create trigger portfolio_items_clear_invalid_covers
before update of category_id, published or delete on public.portfolio_items
for each row execute function public.clear_invalid_portfolio_category_covers();

create or replace function public.validate_portfolio_category_cover()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  cover_category_id uuid;
  cover_published boolean;
begin
  if new.cover_portfolio_item_id is null then
    return new;
  end if;

  select category_id, published
    into cover_category_id, cover_published
  from public.portfolio_items
  where id = new.cover_portfolio_item_id;

  if not found or cover_category_id is distinct from new.id or cover_published is distinct from true then
    raise exception 'Coperta trebuie să fie o fotografie publicată din aceeași categorie.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists portfolio_categories_validate_cover on public.portfolio_categories;
create trigger portfolio_categories_validate_cover
before insert or update of cover_portfolio_item_id, id on public.portfolio_categories
for each row execute function public.validate_portfolio_category_cover();

create table if not exists public.portfolio_batches (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  notes text not null default '',
  created_by uuid not null references auth.users(id) on delete cascade,
  target_category_id uuid references public.portfolio_categories(id) on delete set null,
  status text not null default 'draft'
    check (status in ('draft', 'processing', 'completed', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint portfolio_batches_name_not_blank check (length(btrim(name)) > 0)
);

create index if not exists portfolio_batches_updated_idx
  on public.portfolio_batches (updated_at desc);

create table if not exists public.portfolio_batch_items (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.portfolio_batches(id) on delete cascade,
  media_id uuid not null references public.media(id) on delete cascade,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (batch_id, media_id)
);

create index if not exists portfolio_batch_items_order_idx
  on public.portfolio_batch_items (batch_id, sort_order, created_at);

-- Admin/server-function mediated access only. No anon/authenticated policies.
alter table public.portfolio_categories enable row level security;
alter table public.portfolio_batches enable row level security;
alter table public.portfolio_batch_items enable row level security;


-- Import is a single database transaction. The caller must authenticate and
-- verify admin ownership before invoking this service-role-only RPC.
create or replace function public.portfolio_import_batch(
  p_batch_id uuid,
  p_owner_id uuid,
  p_target_category_id uuid,
  p_decisions jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  batch_row public.portfolio_batches%rowtype;
  category_row public.portfolio_categories%rowtype;
  decision record;
  inserted_count integer := 0;
  moved_count integer := 0;
  kept_count integer := 0;
  skipped_count integer := 0;
  next_order integer;
  media_row public.media%rowtype;
  existing_row public.portfolio_items%rowtype;
  batch_item_count integer;
  decision_count integer;
  unique_decision_count integer;
begin
  select * into batch_row
  from public.portfolio_batches
  where id = p_batch_id and created_by = p_owner_id
  for update;

  if not found then
    raise exception 'Colecția nu a fost găsită.' using errcode = 'P0002';
  end if;

  select * into category_row
  from public.portfolio_categories
  where id = p_target_category_id;

  if not found then
    raise exception 'Categoria destinație nu există.' using errcode = '23503';
  end if;

  if jsonb_typeof(p_decisions) <> 'array' then
    raise exception 'Lista deciziilor este invalidă.' using errcode = '22023';
  end if;

  select count(*) into batch_item_count
  from public.portfolio_batch_items where batch_id = p_batch_id;
  select count(*), count(distinct media_id)
    into decision_count, unique_decision_count
  from jsonb_to_recordset(p_decisions) as x(media_id uuid, action text);
  if decision_count <> batch_item_count or unique_decision_count <> batch_item_count then
    raise exception 'Fiecare fotografie din colecție trebuie să aibă exact o decizie.' using errcode = '22023';
  end if;

  select coalesce(max(sort_order) + 1, 0) into next_order
  from public.portfolio_items
  where category_id = p_target_category_id;

  for decision in
    select * from jsonb_to_recordset(p_decisions)
      as x(media_id uuid, action text)
  loop
    if not exists (
      select 1 from public.portfolio_batch_items
      where batch_id = p_batch_id and media_id = decision.media_id
    ) then
      raise exception 'Fotografia nu aparține colecției.' using errcode = '22023';
    end if;

    select * into media_row from public.media
    where id = decision.media_id and type = 'photo';
    if not found then
      raise exception 'O fotografie selectată nu mai este disponibilă.' using errcode = 'P0002';
    end if;

    select * into existing_row from public.portfolio_items
    where media_id = decision.media_id
    for update;

    if decision.action = 'skip' then
      skipped_count := skipped_count + 1;
    elsif decision.action = 'keep' then
      if not found then
        raise exception 'Acțiunea păstrează necesită o fotografie deja existentă.' using errcode = '22023';
      end if;
      kept_count := kept_count + 1;
    elsif decision.action = 'add' then
      if found then
        raise exception 'Fotografia există deja; selectați păstrează sau mută.' using errcode = '23505';
      end if;
      insert into public.portfolio_items
        (media_id, title, category, category_id, description, sort_order, published)
      values (
        decision.media_id,
        left(regexp_replace(coalesce(media_row.filename, 'Fotografie'), '\.[^.]+$', ''), 160),
        category_row.name,
        p_target_category_id,
        '',
        next_order,
        false
      );
      next_order := next_order + 1;
      inserted_count := inserted_count + 1;
    elsif decision.action = 'move' then
      if not found then
        raise exception 'Acțiunea mută necesită o fotografie deja existentă.' using errcode = '22023';
      end if;
      if existing_row.category_id <> p_target_category_id then
        update public.portfolio_items
        set category_id = p_target_category_id,
            category = category_row.name,
            sort_order = next_order,
            updated_at = now()
        where id = existing_row.id;
        next_order := next_order + 1;
        moved_count := moved_count + 1;
      else
        kept_count := kept_count + 1;
      end if;
    else
      raise exception 'Acțiune de import necunoscută.' using errcode = '22023';
    end if;
  end loop;

  update public.portfolio_batches
  set status = 'completed', target_category_id = p_target_category_id, updated_at = now()
  where id = p_batch_id;

  return jsonb_build_object(
    'added', inserted_count,
    'moved', moved_count,
    'kept', kept_count,
    'skipped', skipped_count
  );
end;
$$;

revoke all on function public.portfolio_import_batch(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.portfolio_import_batch(uuid, uuid, uuid, jsonb) to service_role;


create or replace function public.portfolio_reorder_category_items(
  p_category_id uuid,
  p_item_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  expected_count integer;
  supplied_count integer;
begin
  select count(*) into expected_count
  from public.portfolio_items where category_id = p_category_id;

  select count(*) into supplied_count from unnest(p_item_ids);
  if supplied_count <> expected_count
     or supplied_count <> (select count(distinct id) from unnest(p_item_ids) as u(id)) then
    raise exception 'Lista de ordonare incompletă sau cu duplicate.' using errcode = '22023';
  end if;

  if exists (
    select 1
    from unnest(p_item_ids) as requested(id)
    left join public.portfolio_items p on p.id = requested.id
    where p.id is null or p.category_id <> p_category_id
  ) then
    raise exception 'Lista conține fotografii din altă categorie.' using errcode = '22023';
  end if;

  update public.portfolio_items p
  set sort_order = ordered.position - 1,
      updated_at = now()
  from unnest(p_item_ids) with ordinality as ordered(id, position)
  where p.id = ordered.id;
end;
$$;

revoke all on function public.portfolio_reorder_category_items(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.portfolio_reorder_category_items(uuid, uuid[]) to service_role;