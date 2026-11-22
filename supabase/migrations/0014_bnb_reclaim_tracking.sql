-- ============================================================================
-- Migration 0014: Track On-Click BNB Reclaim to Master Wallet
-- Records native BNB sweeps from unique BIP-44 deposit addresses back to
-- MASTER_SWEEP_WALLET_ADDRESS.
-- ============================================================================

ALTER TABLE public.deposit_sessions
  ADD COLUMN IF NOT EXISTS bnb_reclaim_tx_hash TEXT,
  ADD COLUMN IF NOT EXISTS bnb_reclaimed_amount NUMERIC(36, 18) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS bnb_reclaimed_at TIMESTAMPTZ;
