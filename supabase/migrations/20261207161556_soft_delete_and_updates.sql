-- Soft delete for titles, series and licensors, and write access for the update endpoints
-- (PATCH /api/titles|series|licensors/:id, DELETE ... /:id).

-- Deleted rows stay in the table, hidden from the app: deleted_at is set instead of removing them.
alter table public.titles    add column if not exists deleted_at timestamptz, add column if not exists deleted_by text;
alter table public.series    add column if not exists deleted_at timestamptz, add column if not exists deleted_by text;
alter table public.licensors add column if not exists deleted_at timestamptz, add column if not exists deleted_by text;

-- Counts leave deleted rows out.
create or replace view public.licensor_stats with (security_invoker = true) as
select
  l.id as licensor_id,
  (select count(*) from public.series s          where s.licensor_id = l.id and s.deleted_at is null) as series_count,
  (select count(*) from public.titles t          where t.licensor_id = l.id and t.deleted_at is null) as title_count,
  (select count(*) from public.archived_titles a where a.licensor_id = l.id) as archived_count
from public.licensors l;

create or replace view public.series_stats with (security_invoker = true) as
select
  s.id as series_id,
  (select count(*) from public.titles t          where t.series_id = s.id and t.deleted_at is null) as title_count,
  (select count(*) from public.archived_titles a where a.series_id = s.id) as archived_count
from public.series s;

-- Updates (and soft deletes) go through the service role. Genres are replaced on update,
-- and a renamed title keeps its old name in renamed_titles.
grant update on public.licensors, public.series, public.titles to service_role;
grant delete on public.series_genres, public.title_genres to service_role;
grant insert on public.renamed_titles to service_role;
