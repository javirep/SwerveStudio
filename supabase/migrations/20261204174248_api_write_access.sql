-- The app's create endpoints (POST /api/licensors, /api/series, /api/titles) write with the service role.
-- Insert only; delete on series/titles is just so a create can be undone when its genres fail to save.
grant insert on public.licensors, public.series, public.titles, public.series_genres, public.title_genres to service_role;
grant delete on public.series, public.titles to service_role;
