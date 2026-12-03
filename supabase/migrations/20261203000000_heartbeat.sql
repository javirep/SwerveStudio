-- Keeps the Supabase free-tier project from pausing after 7 idle days.
-- pg_cron writes one row per day; scheduled jobs inside the database
-- count as database activity.

create extension if not exists pg_cron with schema pg_catalog;

create table if not exists public.heartbeat (
  id      smallint primary key default 1 check (id = 1),  -- single row
  beat_at timestamptz not null default now()
);

-- Not exposed through the Supabase API (RLS on, no policies).
alter table public.heartbeat enable row level security;

insert into public.heartbeat (id) values (1) on conflict (id) do nothing;

-- Daily at 12:00 UTC. Re-running cron.schedule with the same name replaces the job.
select cron.schedule(
  'daily-heartbeat',
  '0 12 * * *',
  $$ update public.heartbeat set beat_at = now() where id = 1 $$
);
