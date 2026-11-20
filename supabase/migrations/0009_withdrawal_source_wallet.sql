-- ============================================================================
-- Royalty 7 — Migration 0009: Track withdrawal source wallet
-- Deposits (principal) are non-refundable; only ROI and Referral wallet
-- profits may be withdrawn. Rejected withdrawals must return funds to the
-- same wallet they were taken from.
-- ============================================================================

ALTER TABLE public.crypto_withdrawals
  ADD COLUMN IF NOT EXISTS source_wallet TEXT NOT NULL DEFAULT 'available';

ALTER TABLE public.crypto_withdrawals
  DROP CONSTRAINT IF EXISTS crypto_withdrawals_source_wallet_check;

ALTER TABLE public.crypto_withdrawals
  ADD CONSTRAINT crypto_withdrawals_source_wallet_check
  CHECK (source_wallet IN ('available', 'roi', 'referral'));
