-- Archived titles (same structure and rules as titles) and renamed titles.

-- ── Archived titles ───────────────────────────────────────────────────────
-- LIKE ... INCLUDING ALL copies columns, defaults, CHECK constraints and indexes,
-- but not foreign keys or triggers, so those are added below.
create table if not exists public.archived_titles (
  like public.titles including all,
  archived_at timestamptz not null default now()
);

alter table public.archived_titles
  add constraint archived_titles_licensor_id_fkey
    foreign key (licensor_id) references public.licensors (id) on delete set null,
  add constraint archived_titles_country_of_origin_fkey
    foreign key (country_of_origin) references public.countries (code);

drop trigger if exists archived_titles_set_updated_at on public.archived_titles;
create trigger archived_titles_set_updated_at
  before update on public.archived_titles
  for each row execute function public.set_updated_at();

alter table public.archived_titles enable row level security;

create table if not exists public.archived_title_genres (
  title_id  uuid     not null references public.archived_titles (id) on delete cascade,
  genre_id  smallint not null references public.genres (id) on delete restrict,
  position  smallint not null default 0,
  primary key (title_id, genre_id)
);
create index if not exists archived_title_genres_genre_id_idx on public.archived_title_genres (genre_id);
alter table public.archived_title_genres enable row level security;

-- Columns are copied by name, so these keep working as columns are added
-- (any new titles column must also be added to archived_titles).
create or replace function public.titles_column_list()
returns text language sql stable set search_path = '' as $$
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position)
  from information_schema.columns
  where table_schema = 'public' and table_name = 'titles';
$$;

-- Move a title and its genres to the archive:  select public.archive_title('<guid>');
create or replace function public.archive_title(p_title_id uuid)
returns void language plpgsql set search_path = '' as $$
declare cols text := public.titles_column_list(); n int;
begin
  execute format('insert into public.archived_titles (%s) select %s from public.titles where id = $1', cols, cols)
    using p_title_id;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Title % not found in titles', p_title_id; end if;

  insert into public.archived_title_genres (title_id, genre_id, position)
  select title_id, genre_id, position from public.title_genres where title_id = p_title_id;

  delete from public.titles where id = p_title_id;  -- cascades to title_genres
end $$;

-- Bring an archived title back:  select public.restore_title('<guid>');
create or replace function public.restore_title(p_title_id uuid)
returns void language plpgsql set search_path = '' as $$
declare cols text := public.titles_column_list(); n int;
begin
  execute format('insert into public.titles (%s) select %s from public.archived_titles where id = $1', cols, cols)
    using p_title_id;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Title % not found in archived_titles', p_title_id; end if;

  insert into public.title_genres (title_id, genre_id, position)
  select title_id, genre_id, position from public.archived_title_genres where title_id = p_title_id;

  delete from public.archived_titles where id = p_title_id;  -- cascades to archived_title_genres
end $$;

-- Only callable with database credentials (not through the public API).
revoke execute on function public.archive_title(uuid), public.restore_title(uuid), public.titles_column_list()
  from public, anon, authenticated;

-- ── Renamed titles ────────────────────────────────────────────────────────
-- Previous names of a title (MT "Renamed Titles" tab). A title can be renamed
-- more than once. title_id is the Title GUID; no foreign key, because the title
-- may live in titles or in archived_titles.
create table if not exists public.renamed_titles (
  title_id   uuid not null,
  old_title  text not null check (btrim(old_title) <> ''),
  primary key (title_id, old_title)
);
alter table public.renamed_titles enable row level security;
