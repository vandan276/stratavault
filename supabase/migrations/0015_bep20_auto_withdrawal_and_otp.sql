-- ============================================================================
-- Royalty 7 — Automated USDT (BEP-20) 2-Hop Withdrawal, BscScan Beneficiary
-- Verification & Email OTP Security
-- Migration 0015
-- ============================================================================

-- 1. Dedicated BIP-44 sequence for unique one-time withdrawal relay addresses
--    Path: m/44'/60'/0'/1/{index} (completely isolated from deposit branch 0)
CREATE SEQUENCE IF NOT EXISTS public.bep20_withdrawal_address_index_seq
  START WITH 1
  INCREMENT BY 1
  NO MINVALUE
  NO MAXVALUE
  CACHE 1;

-- 2. Extend saved beneficiaries (`wallet_addresses`) with BscScan verification proof
ALTER TABLE public.wallet_addresses
  ADD COLUMN IF NOT EXISTS bscscan_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS bscscan_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS bscscan_verification_tier TEXT,
  ADD COLUMN IF NOT EXISTS bscscan_proof JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 3. Single-use Email OTP challenges bound strictly to withdrawal parameters
CREATE TABLE IF NOT EXISTS public.withdrawal_otps (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  source_wallet       TEXT NOT NULL CHECK (source_wallet IN ('roi', 'referral')),
  amount              NUMERIC(36, 18) NOT NULL CHECK (amount > 0),
  destination_address TEXT NOT NULL,
  beneficiary_label   TEXT,
  otp_hash            TEXT NOT NULL,
  attempts            INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts        INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
  expires_at          TIMESTAMPTZ NOT NULL,
  consumed_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_withdrawal_otps_user_created
  ON public.withdrawal_otps (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_withdrawal_otps_expires
  ON public.withdrawal_otps (expires_at) WHERE consumed_at IS NULL;

-- 4. Automated 2-Hop BEP-20 Payout Tracking:
--    Hop 1: Master Wallet -> Unique HD Relay Wallet (m/44'/60'/0'/1/{index})
--    Gas:   Hot Gas / Master Wallet -> Unique HD Relay Wallet (micro-BNB)
--    Hop 2: Unique HD Relay Wallet -> User Beneficiary Wallet
--    Watch: Checked every 10 seconds on BSC / BscScan until finalized
CREATE TABLE IF NOT EXISTS public.bep20_withdrawal_payouts (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  withdrawal_id          UUID NOT NULL UNIQUE REFERENCES public.crypto_withdrawals(id) ON DELETE CASCADE,
  user_id                UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  destination_address    TEXT NOT NULL,
  amount_usdt            NUMERIC(36, 18) NOT NULL CHECK (amount_usdt > 0),
  relay_address_index    BIGINT NOT NULL UNIQUE,
  relay_derivation_path  TEXT NOT NULL,
  relay_address          TEXT NOT NULL UNIQUE,
  master_wallet          TEXT NOT NULL,
  master_tx_hash         TEXT,
  gas_tx_hash            TEXT,
  gas_bnb_sent           NUMERIC(36, 18),
  user_tx_hash           TEXT UNIQUE,
  block_number           BIGINT,
  confirmations          INTEGER NOT NULL DEFAULT 0 CHECK (confirmations >= 0),
  required_confirmations INTEGER NOT NULL DEFAULT 15 CHECK (required_confirmations > 0),
  status                 TEXT NOT NULL DEFAULT 'PENDING'
                         CHECK (status IN (
                           'PENDING',
                           'MASTER_SENT',
                           'RELAY_GAS_FUNDED',
                           'USER_BROADCASTED',
                           'CONFIRMING',
                           'COMPLETED',
                           'FAILED'
                         )),
  retry_count            INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  error_log              TEXT,
  last_checked_at        TIMESTAMPTZ,
  bscscan_verified_at    TIMESTAMPTZ,
  completed_at           TIMESTAMPTZ,
  bnb_reclaim_tx_hash    TEXT,
  bnb_reclaimed_amount   NUMERIC(36, 18) NOT NULL DEFAULT 0,
  bnb_reclaimed_at       TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bep20_withdrawal_payouts_user
  ON public.bep20_withdrawal_payouts (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bep20_withdrawal_payouts_status
  ON public.bep20_withdrawal_payouts (status, updated_at ASC);
CREATE INDEX IF NOT EXISTS idx_bep20_withdrawal_payouts_relay_lower
  ON public.bep20_withdrawal_payouts (LOWER(relay_address));

-- 5. Enable Row Level Security (RLS)
ALTER TABLE public.withdrawal_otps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bep20_withdrawal_payouts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS withdrawal_otps_system_only ON public.withdrawal_otps;
CREATE POLICY withdrawal_otps_system_only ON public.withdrawal_otps
  FOR ALL USING (
    public.is_system_context()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin'])
  )
  WITH CHECK (
    public.is_system_context()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin'])
  );

DROP POLICY IF EXISTS bep20_withdrawal_payouts_user_select ON public.bep20_withdrawal_payouts;
CREATE POLICY bep20_withdrawal_payouts_user_select ON public.bep20_withdrawal_payouts
  FOR SELECT USING (
    user_id = public.current_app_user_id()
    OR public.is_system_context()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin', 'auditor'])
  );

DROP POLICY IF EXISTS bep20_withdrawal_payouts_system_write ON public.bep20_withdrawal_payouts;
CREATE POLICY bep20_withdrawal_payouts_system_write ON public.bep20_withdrawal_payouts
  FOR ALL USING (
    public.is_system_context()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin'])
  )
  WITH CHECK (
    public.is_system_context()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin'])
  );

-- 6. Grants for application role when present
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stratavault_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.withdrawal_otps TO stratavault_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.bep20_withdrawal_payouts TO stratavault_app;
    GRANT USAGE, SELECT ON SEQUENCE public.bep20_withdrawal_address_index_seq TO stratavault_app;
  END IF;
END $$;
