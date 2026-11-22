-- ============================================================================
-- Royalty 7 — Self-Hosted USDT (BEP-20 / BSC Mainnet) Auto-Deposit & Auto-Sweep
-- Migration 0012: DepositSession, SweepRecord, WalletLedger + Strict RLS
-- ============================================================================

CREATE SEQUENCE IF NOT EXISTS public.bep20_deposit_address_index_seq
  START WITH 1
  INCREMENT BY 1
  NO MINVALUE
  NO MAXVALUE
  CACHE 1;

-- 1. Unique per-session 10-minute BEP-20 HD Deposit Sessions
CREATE TABLE IF NOT EXISTS public.deposit_sessions (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  address_index          BIGINT NOT NULL UNIQUE,
  derivation_path        TEXT NOT NULL,
  deposit_address        TEXT NOT NULL UNIQUE,
  expected_amount        NUMERIC(36, 18),
  amount_detected        NUMERIC(36, 18) NOT NULL DEFAULT 0,
  confirmations          INTEGER NOT NULL DEFAULT 0,
  required_confirmations INTEGER NOT NULL DEFAULT 15,
  status                 TEXT NOT NULL DEFAULT 'AWAITING_PAYMENT'
                         CHECK (status IN ('AWAITING_PAYMENT', 'DETECTED', 'PAID', 'EXPIRED')),
  tx_hash                TEXT UNIQUE,
  from_address           TEXT,
  block_number           BIGINT,
  ledger_transaction_id  UUID REFERENCES public.ledger_transactions(id),
  expires_at             TIMESTAMPTZ NOT NULL,
  detected_at            TIMESTAMPTZ,
  paid_at                TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_deposit_sessions_user_created
  ON public.deposit_sessions (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deposit_sessions_status_expires
  ON public.deposit_sessions (status, expires_at);
CREATE INDEX IF NOT EXISTS idx_deposit_sessions_address_lower
  ON public.deposit_sessions (LOWER(deposit_address));
CREATE INDEX IF NOT EXISTS idx_deposit_sessions_paid_at
  ON public.deposit_sessions (paid_at DESC) WHERE paid_at IS NOT NULL;

-- 2. Master-Wallet Auto-Sweep Execution Records
CREATE TABLE IF NOT EXISTS public.sweep_records (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id      UUID NOT NULL UNIQUE REFERENCES public.deposit_sessions(id) ON DELETE CASCADE,
  deposit_address TEXT NOT NULL,
  master_wallet   TEXT NOT NULL,
  gas_tx_hash     TEXT,
  gas_bnb_sent    NUMERIC(36, 18),
  sweep_tx_hash   TEXT,
  amount_usdt     NUMERIC(36, 18) NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'PENDING'
                  CHECK (status IN ('PENDING', 'GAS_FUNDED', 'SWEPT_TO_MASTER', 'FAILED')),
  retry_count     INTEGER NOT NULL DEFAULT 0,
  error_log       TEXT,
  swept_at        TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sweep_records_status
  ON public.sweep_records (status, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_sweep_records_session
  ON public.sweep_records (session_id);

-- 3. Dedicated User E-Wallet Deposit Ledger (paired with double-entry ledger_entries)
CREATE TABLE IF NOT EXISTS public.wallet_ledger (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  type          TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'COMPLETED'
                CHECK (status IN ('PENDING', 'COMPLETED', 'FAILED', 'REVERSED')),
  amount        NUMERIC(36, 18) NOT NULL,
  balance_after NUMERIC(36, 18) NOT NULL,
  reference_id  TEXT NOT NULL UNIQUE,
  tx_hash       TEXT,
  metadata      JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wallet_ledger_user_created
  ON public.wallet_ledger (user_id, created_at DESC);

-- 4. Enable Row Level Security (RLS)
ALTER TABLE public.deposit_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sweep_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS deposit_sessions_user_select ON public.deposit_sessions;
CREATE POLICY deposit_sessions_user_select ON public.deposit_sessions
  FOR SELECT USING (
    user_id = public.current_app_user_id()
    OR public.is_system_context()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin', 'auditor'])
  );

DROP POLICY IF EXISTS deposit_sessions_system_write ON public.deposit_sessions;
CREATE POLICY deposit_sessions_system_write ON public.deposit_sessions
  FOR ALL USING (
    public.is_system_context()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin'])
  )
  WITH CHECK (
    public.is_system_context()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin'])
  );

DROP POLICY IF EXISTS sweep_records_admin_read_write ON public.sweep_records;
CREATE POLICY sweep_records_admin_read_write ON public.sweep_records
  FOR ALL USING (
    public.is_system_context()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'auditor'])
  )
  WITH CHECK (
    public.is_system_context()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin'])
  );

DROP POLICY IF EXISTS wallet_ledger_user_select ON public.wallet_ledger;
CREATE POLICY wallet_ledger_user_select ON public.wallet_ledger
  FOR SELECT USING (
    user_id = public.current_app_user_id()
    OR public.is_system_context()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'auditor'])
  );

DROP POLICY IF EXISTS wallet_ledger_system_write ON public.wallet_ledger;
CREATE POLICY wallet_ledger_system_write ON public.wallet_ledger
  FOR ALL USING (
    public.is_system_context()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin'])
  )
  WITH CHECK (
    public.is_system_context()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin'])
  );

-- 5. Grants for application role when present (local PG + Supabase)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stratavault_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.deposit_sessions TO stratavault_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.sweep_records TO stratavault_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.wallet_ledger TO stratavault_app;
    GRANT USAGE, SELECT ON SEQUENCE public.bep20_deposit_address_index_seq TO stratavault_app;
  END IF;
END $$;
