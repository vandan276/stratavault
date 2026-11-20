-- ============================================================================
-- Migration 0010: Auto-activate user accounts (no user verification required)
-- ============================================================================
-- New accounts are immediately active upon registration with a valid referral
-- code, and existing accounts in pending_verification or email_verified=FALSE
-- are activated automatically.

ALTER TABLE public.users
  ALTER COLUMN status SET DEFAULT 'active',
  ALTER COLUMN email_verified SET DEFAULT TRUE;

UPDATE public.users
SET
  status = 'active',
  email_verified = TRUE,
  email_verified_at = COALESCE(email_verified_at, NOW())
WHERE status = 'pending_verification'
   OR email_verified = FALSE;
