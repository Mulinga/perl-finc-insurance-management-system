-- Edge Functions use the service role to read profiles, payments, policies, etc.
-- New Supabase projects no longer grant table access to service_role by default,
-- so grant it explicitly (and for future tables created by postgres).
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
