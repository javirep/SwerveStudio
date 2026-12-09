-- Drop the Master Tracker's "Women" flag from titles (and archived titles, which mirror their columns).
-- The Master Tracker still has the column if it's needed again.
alter table public.titles drop column if exists women;
alter table public.archived_titles drop column if exists women;
