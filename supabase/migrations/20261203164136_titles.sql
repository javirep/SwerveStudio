-- Titles: one row per title (episode / event / movie), mirroring the
-- Master Tracker "Titles" tab. Only title-level fields live here.
-- Left out on purpose (they get their own tables later):
--   * platform delivery status + dates (Fubo, Sling, Roku, Pluto, ...) -> title_platforms
--   * deal rights (Window Start/End, Territory, Branded/Unbranded VOD, 3rd Party Linear) -> deals
--   * spreadsheet formulas (Short Syn Len) -> computed below
--   * "In Frequency" (deprecated)

create table if not exists public.titles (
  id                          uuid primary key,            -- MT "Title GUID" (AB)
  title                       text not null,               -- A
  distributor                 text,                        -- B  (-> distributors table later)
  type                        text,                        -- C  Event / Episode / ...
  synopsis                    text,                        -- D
  short_synopsis              text,                        -- E  (< 110 chars in MT)
  short_synopsis_length       int generated always as (char_length(short_synopsis)) stored, -- F
  series_title                text,                        -- G
  series_id                   uuid,                        -- MT "Series GUID" (AC) (-> series table later)
  season_number               int,                         -- H  S#
  episode_number              int,                         -- I  E#
  part_number                 int,                         -- J  P#
  rating                      text,                        -- K  TV-PG, TV-14, ...
  duration_minutes            numeric,                     -- L
  release_date                date,                        -- M
  country_of_origin           text,                        -- N  ISO code
  genres                      text[] not null default '{}',-- O  comma list in MT
  tags                        text[] not null default '{}',-- P  comma list in MT
  main_cast                   text,                        -- Q
  file_path                   text,                        -- R  e.g. A1/A1Combat/
  asset_filename              text,                        -- S  e.g. A1_A1Combat_S01E25
  original_video_filename     text,                        -- T
  original_captions_filename  text,                        -- U
  original_art_filename       text,                        -- V
  textless_art_filename       text,                        -- W
  vertical_art_filename       text,                        -- X
  women                       boolean not null default false, -- Y
  tms_id                      text,                        -- Z
  ad_break_frames             text,                        -- AA
  sling_id                    text unique check (sling_id ~ '^[0-9]{12}$'), -- AD
  sling_category              text,                        -- AE
  analytics_category          text,                        -- AF
  deal_id                     text,                        -- AH (-> deals table later)
  old_title                   text,                        -- BQ
  old_asset_filename          text,                        -- BR
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now()
);

create index if not exists titles_series_id_idx   on public.titles (series_id);
create index if not exists titles_distributor_idx on public.titles (distributor);
create index if not exists titles_asset_filename_idx on public.titles (asset_filename);

-- Keep updated_at current on every update.
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists titles_set_updated_at on public.titles;
create trigger titles_set_updated_at
  before update on public.titles
  for each row execute function public.set_updated_at();

-- Not exposed through the public Supabase API until we add auth + policies.
-- The dashboard Table Editor still shows and edits it.
alter table public.titles enable row level security;
