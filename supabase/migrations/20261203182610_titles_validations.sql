-- Titles validations and cleanup (+ synopsis limit on series).
--
--   licensor_id         replaces the free-text "distributor" (link to public.licensors)
--   type                Movie, Series, Event, Live Event
--   synopsis            <= 250 characters (titles and series)
--   short_synopsis      <= 110 characters
--   rating              G, PG, PG13, TV-G, TV-PG, TV-14 (same as series)
--   release_date        type `date` -> only real dates, always YYYY-MM-DD
--   country_of_origin   ISO 3166-1 alpha-2, linked to public.countries
--   genres              linked through public.title_genres to public.genres (Roku list)
--   ad_break_frames     array of SMPTE drop-frame timecodes "HH:MM:SS;FF" (FF 00-29)
--   sling_category      MMA, Bare Knuckle, Boxing, Movies / Documentries, Pub Sports, Other Sports, Podcasts
--   removed             short_synopsis_length, series_title, part_number, old_title, old_asset_filename

-- ── Series: synopsis limit ────────────────────────────────────────────────
alter table public.series
  add constraint series_synopsis_len_chk
    check (synopsis is null or char_length(synopsis) <= 250);

-- ── Titles: distributor -> licensor_id ────────────────────────────────────
alter table public.titles
  add column licensor_id uuid references public.licensors (id) on delete set null;

update public.titles t
set licensor_id = l.id
from public.licensors l
where l.name = t.distributor;

create index if not exists titles_licensor_id_idx on public.titles (licensor_id);
alter table public.titles drop column distributor;

-- ── Titles: removed columns ───────────────────────────────────────────────
alter table public.titles
  drop column short_synopsis_length,
  drop column series_title,
  drop column part_number,
  drop column old_title,
  drop column old_asset_filename;

-- ── Titles: genres -> link table ──────────────────────────────────────────
create table if not exists public.title_genres (
  title_id  uuid     not null references public.titles (id) on delete cascade,
  genre_id  smallint not null references public.genres (id) on delete restrict,
  position  smallint not null default 0,  -- order from the sheet (0 = primary genre)
  primary key (title_id, genre_id)
);
create index if not exists title_genres_genre_id_idx on public.title_genres (genre_id);
alter table public.title_genres enable row level security;

do $$
declare bad text;
begin
  select string_agg(distinct g, ', ') into bad
  from public.titles t, unnest(t.genres) g
  where lower(btrim(g)) not in (select name from public.genres);
  if bad is not null then
    raise exception 'Unknown genres on existing titles: %', bad;
  end if;
end $$;

insert into public.title_genres (title_id, genre_id, position)
select t.id, g.id, min(x.ord) - 1
from public.titles t
cross join lateral unnest(t.genres) with ordinality as x(name, ord)
join public.genres g on g.name = lower(btrim(x.name))
group by t.id, g.id
on conflict do nothing;

alter table public.titles drop column genres;

-- ── Titles: country -> ISO code ───────────────────────────────────────────
alter table public.titles
  alter column country_of_origin type char(2) using nullif(upper(btrim(country_of_origin)), '');
alter table public.titles
  add constraint titles_country_of_origin_fkey
    foreign key (country_of_origin) references public.countries (code);

-- ── Titles: ad break frames -> array of "HH:MM:SS;FF" ─────────────────────
alter table public.titles
  alter column ad_break_frames type text[]
  using case when nullif(btrim(ad_break_frames), '') is null then null
             else regexp_split_to_array(btrim(ad_break_frames), '\s*,\s*') end;

-- ── Titles: value checks ──────────────────────────────────────────────────
alter table public.titles
  add constraint titles_type_chk
    check (type is null or type in ('Movie', 'Series', 'Event', 'Live Event')),
  add constraint titles_synopsis_len_chk
    check (synopsis is null or char_length(synopsis) <= 250),
  add constraint titles_short_synopsis_len_chk
    check (short_synopsis is null or char_length(short_synopsis) <= 110),
  add constraint titles_rating_chk
    check (rating is null or rating in ('G', 'PG', 'PG13', 'TV-G', 'TV-PG', 'TV-14')),
  add constraint titles_ad_break_frames_chk
    check (ad_break_frames is null or array_to_string(ad_break_frames, ',')
           ~ '^[0-9]{2}:[0-5][0-9]:[0-5][0-9];[0-2][0-9](,[0-9]{2}:[0-5][0-9]:[0-5][0-9];[0-2][0-9])*$'),
  add constraint titles_sling_category_chk
    check (sling_category is null or sling_category in
      ('MMA', 'Bare Knuckle', 'Boxing', 'Movies / Documentries', 'Pub Sports', 'Other Sports', 'Podcasts'));
