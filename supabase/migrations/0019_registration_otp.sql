-- ============================================================================
-- Migration 0019: Email OTP Challenges for New Account Registration
-- Prevents automated spam/enumeration signups by requiring verified email OTP
-- before any new account row is created in public.users.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.registration_otp_challenges (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email        TEXT NOT NULL,
  otp_hash     TEXT NOT NULL,
  attempts     INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  expires_at   TIMESTAMPTZ NOT NULL,
  consumed_at  TIMESTAMPTZ,
  ip_address   INET,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reg_otp_email_created
  ON public.registration_otp_challenges (LOWER(email), created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reg_otp_ip_created
  ON public.registration_otp_challenges (ip_address, created_at DESC);

ALTER TABLE public.registration_otp_challenges ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS reg_otp_system_all ON public.registration_otp_challenges;
CREATE POLICY reg_otp_system_all ON public.registration_otp_challenges FOR ALL
  USING (public.is_system_context())
  WITH CHECK (public.is_system_context());
