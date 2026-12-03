-- Series: the licensor is only tracked through licensor_id (link to public.licensors),
-- and the short synopsis length is no longer stored.
alter table public.series drop column if exists licensor_name;
alter table public.series drop column if exists short_synopsis_length;
