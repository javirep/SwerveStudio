-- Licensors and Series, mirroring the Master Tracker "Licensors" and "Series" tabs.
--
-- The MT Licensors tab is incomplete (Series/Titles use ~33 licensor names not
-- listed there, some with typos), so series keep the raw sheet value in
-- licensor_name next to a nullable licensor_id link. Cleanup comes later.

-- ── Licensors ──────────────────────────────────────────────────────────────
create table if not exists public.licensors (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,           -- MT Licensors A "Licensor"
  code        text unique,                    -- MT Licensors D "Licensor ID" (e.g. ATX, A1)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
-- "Has Active Titles (Formula)" is derived; it becomes a view once titles are linked.

drop trigger if exists licensors_set_updated_at on public.licensors;
create trigger licensors_set_updated_at
  before update on public.licensors
  for each row execute function public.set_updated_at();

alter table public.licensors enable row level security;

-- ── Series ─────────────────────────────────────────────────────────────────
create table if not exists public.series (
  id                       uuid primary key,              -- MT Series C "GUID" (= Titles "Series GUID")
  name                     text not null,                 -- A "Series Name"
  licensor_id              uuid references public.licensors (id) on delete set null,
  licensor_name            text,                          -- B "Licensor", raw value from the sheet
  sling_id                 text unique check (sling_id ~ '^[0-9]{12}$'), -- D
  tms_id                   text,                          -- E
  synopsis                 text,                          -- F
  short_synopsis           text,                          -- G (< 110 chars in MT)
  short_synopsis_length    int generated always as (char_length(short_synopsis)) stored,
  release_date             date,                          -- H
  rating                   text,                          -- I
  genres                   text[] not null default '{}',  -- J
  main_cast                text,                          -- K
  tags                     text[] not null default '{}',  -- L
  default_art_filename     text,                          -- M
  background_art_filename  text,                          -- N
  vertical_art_filename    text,                          -- O
  box_art_filename         text,                          -- P
  hero_art_filename        text,                          -- Q
  country                  text,                          -- R
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create index if not exists series_licensor_id_idx on public.series (licensor_id);
create index if not exists series_name_idx        on public.series (name);

drop trigger if exists series_set_updated_at on public.series;
create trigger series_set_updated_at
  before update on public.series
  for each row execute function public.set_updated_at();

alter table public.series enable row level security;
