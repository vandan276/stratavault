-- ============================================================================
-- Local PostgreSQL 16 Bootstrap for StrataVault
-- Run once as superuser to provision database, non-superuser RLS runtime role,
-- and Supabase-compatible auth.uid() shim when running outside Supabase Cloud.
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stratavault_app') THEN
    CREATE ROLE stratavault_app WITH LOGIN PASSWORD 'stratavault_dev_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS auth;

CREATE OR REPLACE FUNCTION auth.uid()
RETURNS UUID AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid;
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION auth.role()
RETURNS TEXT AS $$
  SELECT COALESCE(NULLIF(current_setting('app.current_role', true), ''), 'anon');
$$ LANGUAGE sql STABLE;

GRANT USAGE ON SCHEMA public TO stratavault_app;
GRANT USAGE ON SCHEMA auth TO stratavault_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO stratavault_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO stratavault_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO stratavault_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO stratavault_app;
