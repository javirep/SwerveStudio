-- Read-only counts for the Swerve Studio app.
-- security_invoker = true: the views follow the RLS rules of the underlying
-- tables, so they are not readable through the public API either.

create or replace view public.licensor_stats with (security_invoker = true) as
select
  l.id as licensor_id,
  (select count(*) from public.series s          where s.licensor_id = l.id) as series_count,
  (select count(*) from public.titles t          where t.licensor_id = l.id) as title_count,
  (select count(*) from public.archived_titles a where a.licensor_id = l.id) as archived_count
from public.licensors l;

create or replace view public.series_stats with (security_invoker = true) as
select
  s.id as series_id,
  (select count(*) from public.titles t          where t.series_id = s.id) as title_count,
  (select count(*) from public.archived_titles a where a.series_id = s.id) as archived_count
from public.series s;
