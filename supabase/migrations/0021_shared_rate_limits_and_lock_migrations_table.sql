-- ============================================================================
-- Migration 0021: Shared API rate limits + lock down schema_migrations
--   Idempotent: re-run on every production deploy by scripts/ensure-migration-0015.ts
-- ============================================================================

-- Counters shared by every server instance. bucket_key is a SHA-256 hash, so no IPs are stored.
CREATE TABLE IF NOT EXISTS public.api_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  hits       INTEGER NOT NULL DEFAULT 1 CHECK (hits > 0),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_api_rate_limits_expires
  ON public.api_rate_limits (expires_at);

ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS api_rate_limits_system_only ON public.api_rate_limits;
CREATE POLICY api_rate_limits_system_only ON public.api_rate_limits FOR ALL
  USING (public.is_system_context())
  WITH CHECK (public.is_system_context());

-- The migration tracker had no row rules, so Supabase's public API roles could reach it.
CREATE TABLE IF NOT EXISTS public.schema_migrations (
  filename   TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS schema_migrations_system_only ON public.schema_migrations;
CREATE POLICY schema_migrations_system_only ON public.schema_migrations FOR ALL
  USING (public.is_system_context())
  WITH CHECK (public.is_system_context());

DO $$
DECLARE
  v_role TEXT;
BEGIN
  FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_role) THEN
      EXECUTE format(
        'REVOKE ALL ON public.api_rate_limits, public.schema_migrations FROM %I', v_role
      );
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stratavault_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.api_rate_limits TO stratavault_app;
  END IF;
END $$;
