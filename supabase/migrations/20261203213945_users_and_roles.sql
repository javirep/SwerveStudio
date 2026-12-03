-- Swerve Studio users: one row per Supabase Auth account, with a role.
-- Accounts are created by an admin (sign-up is closed in the dashboard);
-- only @swerve.tv emails are accepted.

create table if not exists public.users (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null unique check (email = lower(email) and email ~ '@swerve\.tv$'),
  full_name   text,
  role        text not null default 'viewer' check (role in ('admin', 'editor', 'viewer')),
  is_active   boolean not null default true,  -- false = can't sign in to the app
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

drop trigger if exists users_set_updated_at on public.users;
create trigger users_set_updated_at
  before update on public.users
  for each row execute function public.set_updated_at();

-- Not readable through the public API; the app reads it server-side.
alter table public.users enable row level security;

-- Keep public.users in step with Supabase Auth.
create or replace function public.handle_auth_user_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email is null or lower(new.email) !~ '@swerve\.tv$' then
    raise exception 'Only @swerve.tv accounts can use Swerve Studio';
  end if;

  if tg_op = 'INSERT' then
    insert into public.users (id, email, full_name)
    values (new.id, lower(new.email), nullif(new.raw_user_meta_data ->> 'full_name', ''))
    on conflict (id) do nothing;
  elsif new.email is distinct from old.email then
    update public.users set email = lower(new.email) where id = new.id;
  end if;
  return new;
end $$;

revoke execute on function public.handle_auth_user_change() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_auth_user_change();

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row execute function public.handle_auth_user_change();

-- The app's server role reads users (default privileges already grant select);
-- admins will change roles through the app later.
grant select, update (full_name, role, is_active) on public.users to service_role;
