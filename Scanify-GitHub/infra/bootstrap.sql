\set ON_ERROR_STOP on
\getenv app_password POSTGRES_PASSWORD

create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create role authenticator login noinherit password :'app_password';
grant anon, authenticated, service_role to authenticator;
create role supabase_auth_admin login noinherit createrole password :'app_password';
create role supabase_storage_admin login noinherit createrole password :'app_password';
create role supabase_admin login superuser password :'app_password';

create schema auth authorization supabase_auth_admin;
create schema storage authorization supabase_storage_admin;
create schema realtime authorization supabase_admin;
create schema _realtime authorization supabase_admin;
create schema extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;
grant usage on schema public, extensions to anon,authenticated,service_role,supabase_auth_admin,supabase_storage_admin,supabase_admin;
grant usage on schema auth to anon,authenticated,service_role,supabase_storage_admin,supabase_admin;
grant usage on schema storage to anon,authenticated,service_role,supabase_admin,authenticator;
grant usage on schema realtime to anon,authenticated,service_role;
grant anon, authenticated, service_role to supabase_storage_admin;
grant create on schema public to supabase_auth_admin,supabase_admin;
alter role supabase_auth_admin set search_path=auth,public,extensions;
alter role supabase_storage_admin set search_path=storage,public,extensions;

create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true),''),
    nullif(current_setting('request.jwt.claims', true),'')::jsonb->>'sub')::uuid;
$$;
create function auth.role() returns text language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true),''),
    nullif(current_setting('request.jwt.claims', true),'')::jsonb->>'role');
$$;
create function auth.email() returns text language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.email', true),''),
    nullif(current_setting('request.jwt.claims', true),'')::jsonb->>'email');
$$;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true),''),'{}')::jsonb;
$$;
grant execute on all functions in schema auth to anon,authenticated,service_role,supabase_storage_admin,supabase_admin;
alter default privileges for role postgres in schema public grant all on tables to service_role;
alter default privileges for role postgres in schema public grant execute on functions to service_role;
alter default privileges for role supabase_storage_admin in schema storage
  grant select,insert,update,delete on tables to service_role;
alter default privileges for role supabase_storage_admin in schema storage grant select on tables to anon,authenticated;
alter function auth.uid() owner to supabase_auth_admin;
alter function auth.role() owner to supabase_auth_admin;
alter function auth.email() owner to supabase_auth_admin;
alter function auth.jwt() owner to supabase_auth_admin;

grant create on database postgres to supabase_storage_admin;
