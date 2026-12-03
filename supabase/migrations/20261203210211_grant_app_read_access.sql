-- Let the Swerve Studio app read data through the Supabase API.
-- The app uses the secret key (service_role) on the server only.
-- Read-only on purpose: no insert/update/delete until the app needs it.
-- anon / authenticated (publishable key, browsers) get nothing.
grant select on all tables in schema public to service_role;

-- Tables and views created later by migrations are readable by the app too.
alter default privileges in schema public grant select on tables to service_role;
