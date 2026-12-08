-- Where each title is on each VOD platform (replaces the Master Tracker's Roku / Sling / Fubo / ... columns).
--   platforms              one row per platform; adding one is an insert, not a schema change
--   platform_statuses      each platform's own workflow statuses, in order
--   title_platforms        one row per title x platform with its current status (no row = not tracked yet)
--   title_platform_events  history of status changes, written by a trigger

-- ── Platforms ─────────────────────────────────────────────────────────────
create table if not exists public.platforms (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name        text not null unique,
  mt_column   text,                       -- Master Tracker column it was imported from, if any
  position    int  not null default 0,    -- display order
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
alter table public.platforms enable row level security;

-- ── Statuses per platform ────────────────────────────────────────────────
create table if not exists public.platform_statuses (
  id           uuid primary key default gen_random_uuid(),
  platform_id  uuid not null references public.platforms (id) on delete cascade,
  code         text not null check (code ~ '^[a-z0-9_]+$'),  -- stable id for code/API; the label can be renamed
  label        text not null,                                 -- shown in the app
  position     int  not null,                                 -- order in the platform's workflow
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  unique (platform_id, code),
  unique (platform_id, label),
  unique (platform_id, id)                                    -- target of title_platforms' composite key
);
alter table public.platform_statuses enable row level security;

-- ── Current status of each title on each platform ─────────────────────────
create table if not exists public.title_platforms (
  title_id        uuid not null references public.titles (id) on delete cascade,
  platform_id     uuid not null references public.platforms (id) on delete restrict,
  status_id       uuid not null,
  platform_ref    text,          -- the platform's own id for the title (Roku content id, Sling id, ...)
  live_on         date,          -- when it went live on the platform
  removed_on      date,          -- when it came down
  notes           text,
  updated_at      timestamptz not null default now(),
  updated_by      text,          -- email, "api-key" or "import"
  updated_source  text not null default 'app' check (updated_source in ('app', 'api', 'vod', 'import')),
  primary key (title_id, platform_id),
  -- The status must belong to the same platform.
  foreign key (platform_id, status_id) references public.platform_statuses (platform_id, id) on delete restrict,
  constraint title_platforms_dates_check check (removed_on is null or live_on is null or removed_on >= live_on)
);
create index if not exists title_platforms_platform_status_idx on public.title_platforms (platform_id, status_id);
alter table public.title_platforms enable row level security;

-- ── History ──────────────────────────────────────────────────────────────
create table if not exists public.title_platform_events (
  id              bigint generated always as identity primary key,
  title_id        uuid not null references public.titles (id) on delete cascade,
  platform_id     uuid not null references public.platforms (id) on delete cascade,
  from_status_id  uuid references public.platform_statuses (id) on delete set null,  -- null: first status
  to_status_id    uuid references public.platform_statuses (id) on delete set null,  -- null: tracking removed
  changed_at      timestamptz not null default now(),
  changed_by      text,
  source          text not null
);
create index if not exists title_platform_events_title_idx on public.title_platform_events (title_id, changed_at desc);
alter table public.title_platform_events enable row level security;

create or replace function public.log_title_platform_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into title_platform_events (title_id, platform_id, from_status_id, to_status_id, changed_by, source)
    values (new.title_id, new.platform_id, null, new.status_id, new.updated_by, new.updated_source);
  elsif tg_op = 'UPDATE' then
    if new.status_id is distinct from old.status_id then
      insert into title_platform_events (title_id, platform_id, from_status_id, to_status_id, changed_by, source)
      values (new.title_id, new.platform_id, old.status_id, new.status_id, new.updated_by, new.updated_source);
    end if;
  elsif tg_op = 'DELETE' then
    insert into title_platform_events (title_id, platform_id, from_status_id, to_status_id, changed_by, source)
    values (old.title_id, old.platform_id, old.status_id, null, old.updated_by, old.updated_source);
    return old;
  end if;
  return new;
end $$;

drop trigger if exists title_platforms_log on public.title_platforms;
create trigger title_platforms_log
  after insert or update or delete on public.title_platforms
  for each row execute function public.log_title_platform_change();

drop trigger if exists title_platforms_set_updated_at on public.title_platforms;
create trigger title_platforms_set_updated_at
  before update on public.title_platforms
  for each row execute function public.set_updated_at();

-- Counts per platform and status, active titles only (for the overview).
create or replace view public.platform_status_counts as
  select tp.platform_id, tp.status_id, count(*)::int as titles
  from public.title_platforms tp
  join public.titles t on t.id = tp.title_id and t.deleted_at is null
  group by tp.platform_id, tp.status_id;

grant select on public.platforms, public.platform_statuses, public.title_platforms, public.title_platform_events,
  public.platform_status_counts to service_role;
grant insert, update, delete on public.title_platforms to service_role;

-- ── Seed: platforms and the statuses the Master Tracker / next_vod_master_sync used ───────────
insert into public.platforms (slug, name, mt_column, position) values
  ('roku', 'Roku', 'Roku', 1),
  ('sling', 'Sling', 'Sling', 2),
  ('fubo', 'Fubo', 'Fubo', 3),
  ('pluto', 'Pluto', 'Pluto', 4),
  ('tubi', 'Tubi', null, 5),
  ('xumo', 'Xumo', 'Xumo', 6),
  ('amazon', 'Amazon', 'Amazon', 7),
  ('vizio', 'Vizio', 'Vizio', 8),
  ('fsn', 'FSN', 'FSN', 9),
  ('rsc', 'RSC', 'RSC', 10),
  ('future-today', 'Future Today', null, 11),
  ('frequency', 'Frequency', 'In Frequency', 12)
on conflict (slug) do nothing;

insert into public.platform_statuses (platform_id, code, label, position)
select p.id, s.code, s.label, s.position
from public.platforms p
join (values
  ('roku', 'avails_not_sent', 'Avails Not Sent', 1),
  ('roku', 'avails_sent', 'Avails Sent', 2),
  ('roku', 'rejected', 'Rejected', 3),
  ('roku', 'approved', 'Approved', 4),
  ('roku', 'uploading', 'Uploading', 5),
  ('roku', 'pending_metadata', 'Pending Metadata', 6),
  ('roku', 'on_platform', 'On Platform', 7),
  ('roku', 'na', 'N/A', 8),
  ('fubo', 'not_delivered', 'Not Delivered', 1),
  ('fubo', 'uploading', 'Uploading', 2),
  ('fubo', 'delivered', 'Delivered', 3),
  ('fubo', 'na', 'N/A', 4),
  ('frequency', 'not_in_frequency', 'Not in Frequency', 1),
  ('frequency', 'in_frequency', 'In Frequency', 2)
) as s (slug, code, label, position) on s.slug = p.slug
on conflict (platform_id, code) do nothing;

-- Sling's list (Not Delivered / Uploading / Delivered / On Platform / N/A) for the other platforms too;
-- the Master Tracker import adds any other value it finds.
insert into public.platform_statuses (platform_id, code, label, position)
select p.id, s.code, s.label, s.position
from public.platforms p
cross join (values
  ('not_delivered', 'Not Delivered', 1),
  ('uploading', 'Uploading', 2),
  ('delivered', 'Delivered', 3),
  ('on_platform', 'On Platform', 4),
  ('na', 'N/A', 5)
) as s (code, label, position)
where p.slug not in ('roku', 'fubo', 'frequency')
on conflict (platform_id, code) do nothing;
