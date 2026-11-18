-- ============================================================================
-- StrataVault Core Database Schema (PostgreSQL 16 / Supabase Compatible)
-- Migration 0001: Normalized 32+ Tables, Constraints, Triggers & Indexes
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- Utility Trigger: updated_at
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 1. users
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_verification'
    CHECK (status IN ('pending_verification', 'active', 'suspended', 'locked', 'closed')),
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  email_verified_at TIMESTAMPTZ,
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_secret_encrypted TEXT,
  mfa_backup_codes_hash JSONB DEFAULT '[]'::jsonb,
  failed_login_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_login_attempts >= 0),
  locked_until TIMESTAMPTZ,
  lock_reason TEXT,
  last_login_at TIMESTAMPTZ,
  last_login_ip INET,
  supabase_auth_id UUID UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT users_email_lowercase CHECK (email = LOWER(email))
);

CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5, 6, 7. roles, permissions, role_permissions, user_roles
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  is_system BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  module TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, role_id)
);

CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON public.user_roles(user_id);

-- ----------------------------------------------------------------------------
-- 2. user_profiles
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone_number TEXT NOT NULL,
  country_code CHAR(2) NOT NULL,
  jurisdiction_status TEXT NOT NULL DEFAULT 'allowed'
    CHECK (jurisdiction_status IN ('allowed', 'restricted', 'review_required')),
  kyc_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (kyc_status IN ('unverified', 'pending', 'under_review', 'verified', 'rejected')),
  referred_by_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  referred_by_code TEXT,
  notification_preferences JSONB NOT NULL DEFAULT '{"email_security":true,"email_deposits":true,"email_withdrawals":true,"email_distributions":true,"in_app_all":true}'::jsonb,
  withdrawal_cooling_off_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_user_profiles_updated_at
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_user_profiles_country ON public.user_profiles(country_code);
CREATE INDEX IF NOT EXISTS idx_user_profiles_kyc_status ON public.user_profiles(kyc_status);

-- ----------------------------------------------------------------------------
-- 3. user_sessions (+ auth tokens & login history)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  device_fingerprint TEXT,
  device_label TEXT,
  user_agent TEXT,
  ip_address INET,
  country_code TEXT,
  mfa_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  revoke_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON public.user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_active ON public.user_sessions(user_id, is_active) WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS public.user_auth_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  token_type TEXT NOT NULL CHECK (token_type IN ('email_verification', 'password_reset', 'admin_password_reset')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  requested_by_admin_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_auth_tokens_user_type ON public.user_auth_tokens(user_id, token_type);

CREATE TABLE IF NOT EXISTS public.login_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  email_attempted TEXT NOT NULL,
  success BOOLEAN NOT NULL,
  failure_reason TEXT,
  ip_address INET,
  user_agent TEXT,
  device_fingerprint TEXT,
  country_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_login_history_user_id ON public.login_history(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_login_history_email ON public.login_history(email_attempted, created_at DESC);

-- ----------------------------------------------------------------------------
-- 4. user_kyc
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_kyc (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  submission_number INTEGER NOT NULL DEFAULT 1,
  document_type TEXT NOT NULL CHECK (document_type IN ('passport', 'national_id', 'drivers_license', 'residence_permit')),
  document_country CHAR(2) NOT NULL,
  document_number_encrypted TEXT NOT NULL,
  document_number_last4 TEXT NOT NULL,
  date_of_birth DATE NOT NULL,
  residential_address_encrypted TEXT NOT NULL,
  front_document_path TEXT NOT NULL,
  back_document_path TEXT,
  selfie_document_path TEXT NOT NULL,
  proof_of_address_path TEXT,
  sanctions_screening_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (sanctions_screening_status IN ('pending', 'clear', 'match_review', 'blocked')),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'under_review', 'approved', 'rejected')),
  rejection_reason TEXT,
  reviewed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_user_kyc_updated_at
  BEFORE UPDATE ON public.user_kyc
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_user_kyc_user_id ON public.user_kyc(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_kyc_status ON public.user_kyc(status);

-- ----------------------------------------------------------------------------
-- 18, 19, 20. Double-Entry Ledger Tables (Immutable)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ledger_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.users(id) ON DELETE RESTRICT,
  account_code TEXT NOT NULL UNIQUE,
  account_type TEXT NOT NULL CHECK (account_type IN ('asset', 'liability', 'equity', 'revenue', 'expense')),
  account_category TEXT NOT NULL CHECK (account_category IN (
    'user_available',
    'user_pending',
    'user_restricted',
    'user_invested_principal',
    'user_referral_pending',
    'user_referral_available',
    'platform_treasury_bep20',
    'platform_treasury_trc20',
    'platform_fee_revenue',
    'platform_yield_funding_pool',
    'platform_referral_funding_pool',
    'platform_external_clearing',
    'platform_suspense'
  )),
  currency TEXT NOT NULL DEFAULT 'USDT',
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ledger_accounts_user ON public.ledger_accounts(user_id, account_category, currency);

CREATE TABLE IF NOT EXISTS public.ledger_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_id TEXT NOT NULL UNIQUE,
  user_id UUID REFERENCES public.users(id) ON DELETE RESTRICT,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN (
    'deposit_pending',
    'deposit_credited',
    'investment_allocation',
    'investment_maturity_principal',
    'distribution_payout',
    'withdrawal_hold',
    'withdrawal_release',
    'withdrawal_settled',
    'referral_accrual',
    'referral_payout',
    'fee_collection',
    'funding_pool_injection',
    'reversal',
    'adjustment'
  )),
  currency TEXT NOT NULL DEFAULT 'USDT',
  amount NUMERIC(36, 18) NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed')),
  description TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  reversal_of_transaction_id UUID REFERENCES public.ledger_transactions(id) ON DELETE RESTRICT,
  created_by UUID REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ledger_tx_user_created ON public.ledger_transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ledger_tx_type ON public.ledger_transactions(transaction_type);

CREATE TABLE IF NOT EXISTS public.ledger_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID NOT NULL REFERENCES public.ledger_transactions(id) ON DELETE RESTRICT,
  account_id UUID NOT NULL REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
  user_id UUID REFERENCES public.users(id) ON DELETE RESTRICT,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('DEBIT', 'CREDIT')),
  amount NUMERIC(36, 18) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'USDT',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ledger_entries_tx ON public.ledger_entries(transaction_id);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_account ON public.ledger_entries(account_id);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_user ON public.ledger_entries(user_id, created_at DESC);

-- Immutability & Double-Entry Balance Enforcement
CREATE OR REPLACE FUNCTION public.prevent_ledger_entry_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Ledger entries are strictly immutable. Create a reversal or adjustment transaction instead.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_ledger_entries_immutable
  BEFORE UPDATE OR DELETE ON public.ledger_entries
  FOR EACH ROW EXECUTE FUNCTION public.prevent_ledger_entry_mutation();

CREATE OR REPLACE FUNCTION public.protect_ledger_transaction_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Ledger transactions cannot be deleted.';
  END IF;
  IF OLD.reference_id <> NEW.reference_id
     OR OLD.transaction_type <> NEW.transaction_type
     OR OLD.currency <> NEW.currency
     OR OLD.amount <> NEW.amount
     OR OLD.user_id IS DISTINCT FROM NEW.user_id THEN
    RAISE EXCEPTION 'Ledger transaction core fields are immutable; only status transition to reversed is allowed.';
  END IF;
  IF OLD.status = 'reversed' AND NEW.status <> 'reversed' THEN
    RAISE EXCEPTION 'Reversed ledger transaction cannot be un-reversed.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_ledger_transactions_protect
  BEFORE UPDATE OR DELETE ON public.ledger_transactions
  FOR EACH ROW EXECUTE FUNCTION public.protect_ledger_transaction_mutation();

CREATE OR REPLACE FUNCTION public.verify_ledger_transaction_balanced()
RETURNS TRIGGER AS $$
DECLARE
  v_tx_id UUID;
  v_count INTEGER;
  v_debits NUMERIC(36, 18);
  v_credits NUMERIC(36, 18);
BEGIN
  IF TG_TABLE_NAME = 'ledger_transactions' THEN
    v_tx_id := NEW.id;
  ELSE
    v_tx_id := NEW.transaction_id;
  END IF;

  SELECT
    COUNT(*),
    COALESCE(SUM(CASE WHEN entry_type = 'DEBIT' THEN amount ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN entry_type = 'CREDIT' THEN amount ELSE 0 END), 0)
  INTO v_count, v_debits, v_credits
  FROM public.ledger_entries
  WHERE transaction_id = v_tx_id;

  IF v_count < 2 THEN
    RAISE EXCEPTION 'Ledger transaction % must have at least 2 entries (found %).', v_tx_id, v_count;
  END IF;

  IF v_debits <= 0 OR v_debits <> v_credits THEN
    RAISE EXCEPTION 'Unbalanced ledger transaction %: debits=% credits=%', v_tx_id, v_debits, v_credits;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER trg_ledger_tx_balanced
  AFTER INSERT ON public.ledger_transactions
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.verify_ledger_transaction_balanced();

CREATE CONSTRAINT TRIGGER trg_ledger_entry_balanced
  AFTER INSERT ON public.ledger_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.verify_ledger_transaction_balanced();

-- ----------------------------------------------------------------------------
-- 8, 9, 10, 11, 12. Investment Management Tables
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.investment_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USDT',
  minimum_investment NUMERIC(36, 18) NOT NULL CHECK (minimum_investment > 0),
  maximum_investment NUMERIC(36, 18) NOT NULL CHECK (maximum_investment >= minimum_investment),
  duration_days INTEGER NOT NULL CHECK (duration_days > 0),
  distribution_frequency TEXT NOT NULL CHECK (distribution_frequency IN ('daily', 'weekly', 'monthly', 'maturity')),
  proposed_rate_percent NUMERIC(10, 4) NOT NULL DEFAULT 0 CHECK (proposed_rate_percent >= 0),
  approved_return_methodology TEXT NOT NULL,
  risk_classification TEXT NOT NULL CHECK (risk_classification IN ('low', 'moderate', 'elevated', 'high')),
  principal_repayment_policy TEXT NOT NULL CHECK (principal_repayment_policy IN ('at_maturity', 'amortized', 'variable_nav')),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'pending_review', 'approved_inactive', 'active', 'paused', 'archived')),
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  legal_approved BOOLEAN NOT NULL DEFAULT FALSE,
  legal_approval_ref TEXT,
  legal_approved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  legal_approved_at TIMESTAMPTZ,
  financial_approved BOOLEAN NOT NULL DEFAULT FALSE,
  financial_approval_ref TEXT,
  financial_approved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  financial_approved_at TIMESTAMPTZ,
  funding_model_approved BOOLEAN NOT NULL DEFAULT FALSE,
  funding_source_policy TEXT,
  eligible_jurisdictions JSONB NOT NULL DEFAULT '["ALL_ALLOWED"]'::jsonb,
  excluded_jurisdictions JSONB NOT NULL DEFAULT '["KP","IR","SY","CU","RU"]'::jsonb,
  disclosure_document_title TEXT NOT NULL,
  disclosure_document_text TEXT NOT NULL,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT investment_product_approval_gate CHECK (
    NOT is_active OR (
      status = 'active'
      AND legal_approved = TRUE
      AND financial_approved = TRUE
      AND funding_model_approved = TRUE
    )
  )
);

CREATE TRIGGER trg_investment_products_updated_at
  BEFORE UPDATE ON public.investment_products
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.investment_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.investment_products(id) ON DELETE RESTRICT,
  amount NUMERIC(36, 18) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'USDT',
  disclosure_accepted BOOLEAN NOT NULL CHECK (disclosure_accepted = TRUE),
  disclosure_accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  jurisdiction_code CHAR(2) NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_review'
    CHECK (status IN ('pending_review', 'approved', 'rejected', 'cancelled')),
  rejection_reason TEXT,
  reviewed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  ledger_transaction_id UUID REFERENCES public.ledger_transactions(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_investment_applications_updated_at
  BEFORE UPDATE ON public.investment_applications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_inv_apps_user ON public.investment_applications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inv_apps_status ON public.investment_applications(status);

CREATE TABLE IF NOT EXISTS public.investment_positions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL UNIQUE REFERENCES public.investment_applications(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.investment_products(id) ON DELETE RESTRICT,
  principal_amount NUMERIC(36, 18) NOT NULL CHECK (principal_amount > 0),
  currency TEXT NOT NULL DEFAULT 'USDT',
  approved_rate_percent NUMERIC(10, 4) NOT NULL CHECK (approved_rate_percent >= 0),
  total_distributions_paid NUMERIC(36, 18) NOT NULL DEFAULT 0 CHECK (total_distributions_paid >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'matured', 'closed', 'suspended')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  maturity_at TIMESTAMPTZ NOT NULL,
  matured_at TIMESTAMPTZ,
  principal_returned BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_investment_positions_updated_at
  BEFORE UPDATE ON public.investment_positions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_inv_positions_user ON public.investment_positions(user_id, status);

CREATE TABLE IF NOT EXISTS public.investment_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  position_id UUID NOT NULL REFERENCES public.investment_positions(id) ON DELETE CASCADE,
  period_number INTEGER NOT NULL CHECK (period_number > 0),
  scheduled_date TIMESTAMPTZ NOT NULL,
  scheduled_amount NUMERIC(36, 18) NOT NULL CHECK (scheduled_amount >= 0),
  currency TEXT NOT NULL DEFAULT 'USDT',
  status TEXT NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'pending_funding_check', 'posted', 'skipped', 'cancelled')),
  distribution_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (position_id, period_number)
);

CREATE INDEX IF NOT EXISTS idx_inv_schedules_due ON public.investment_schedules(scheduled_date, status);

CREATE TABLE IF NOT EXISTS public.distributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  position_id UUID NOT NULL REFERENCES public.investment_positions(id) ON DELETE RESTRICT,
  schedule_id UUID REFERENCES public.investment_schedules(id) ON DELETE SET NULL,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  amount NUMERIC(36, 18) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'USDT',
  funding_source_account_id UUID NOT NULL REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
  funding_source_reference TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('pending', 'approved', 'posted', 'reversed')),
  ledger_transaction_id UUID NOT NULL REFERENCES public.ledger_transactions(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  posted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_distributions_user ON public.distributions(user_id, posted_at DESC);

-- ----------------------------------------------------------------------------
-- 13, 14, 15, 16, 17. Wallets, Crypto Deposits, Withdrawals, Blockchain Txs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  currency TEXT NOT NULL DEFAULT 'USDT',
  available_balance NUMERIC(36, 18) NOT NULL DEFAULT 0 CHECK (available_balance >= 0),
  pending_balance NUMERIC(36, 18) NOT NULL DEFAULT 0 CHECK (pending_balance >= 0),
  restricted_balance NUMERIC(36, 18) NOT NULL DEFAULT 0 CHECK (restricted_balance >= 0),
  invested_balance NUMERIC(36, 18) NOT NULL DEFAULT 0 CHECK (invested_balance >= 0),
  approved_distributions_total NUMERIC(36, 18) NOT NULL DEFAULT 0 CHECK (approved_distributions_total >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, currency)
);

CREATE TRIGGER trg_wallets_updated_at
  BEFORE UPDATE ON public.wallets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.wallet_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  currency TEXT NOT NULL DEFAULT 'USDT',
  network TEXT NOT NULL CHECK (network IN ('BEP20', 'TRC20')),
  address TEXT NOT NULL,
  address_purpose TEXT NOT NULL CHECK (address_purpose IN ('deposit', 'withdrawal_allowlist')),
  label TEXT,
  is_allowlisted BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  verified_via_2fa BOOLEAN NOT NULL DEFAULT FALSE,
  cooling_off_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, network, address, address_purpose)
);

CREATE TRIGGER trg_wallet_addresses_updated_at
  BEFORE UPDATE ON public.wallet_addresses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_wallet_addresses_user ON public.wallet_addresses(user_id, network);

CREATE TABLE IF NOT EXISTS public.crypto_deposits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  currency TEXT NOT NULL DEFAULT 'USDT',
  network TEXT NOT NULL CHECK (network IN ('BEP20', 'TRC20')),
  expected_amount NUMERIC(36, 18) CHECK (expected_amount IS NULL OR expected_amount > 0),
  received_amount NUMERIC(36, 18) CHECK (received_amount IS NULL OR received_amount >= 0),
  deposit_address TEXT NOT NULL,
  from_address TEXT,
  token_contract_address TEXT NOT NULL,
  tx_hash TEXT UNIQUE,
  confirmations INTEGER NOT NULL DEFAULT 0 CHECK (confirmations >= 0),
  required_confirmations INTEGER NOT NULL CHECK (required_confirmations > 0),
  status TEXT NOT NULL DEFAULT 'Initiated'
    CHECK (status IN ('Initiated', 'Awaiting Payment', 'Detected', 'Confirming', 'Confirmed', 'Credited', 'Failed', 'Under Review')),
  discrepancy_type TEXT NOT NULL DEFAULT 'none'
    CHECK (discrepancy_type IN ('none', 'underpayment', 'overpayment', 'wrong_network', 'wrong_contract', 'duplicate_tx', 'suspicious')),
  review_notes TEXT,
  reviewed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  ledger_transaction_id UUID REFERENCES public.ledger_transactions(id) ON DELETE RESTRICT,
  detected_at TIMESTAMPTZ,
  confirmed_at TIMESTAMPTZ,
  credited_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_crypto_deposits_updated_at
  BEFORE UPDATE ON public.crypto_deposits
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_crypto_deposits_user ON public.crypto_deposits(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crypto_deposits_status ON public.crypto_deposits(status);

CREATE TABLE IF NOT EXISTS public.crypto_withdrawals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  currency TEXT NOT NULL DEFAULT 'USDT',
  network TEXT NOT NULL CHECK (network IN ('BEP20', 'TRC20')),
  amount NUMERIC(36, 18) NOT NULL CHECK (amount > 0),
  fee_amount NUMERIC(36, 18) NOT NULL DEFAULT 0 CHECK (fee_amount >= 0),
  net_amount NUMERIC(36, 18) NOT NULL CHECK (net_amount > 0),
  destination_address TEXT NOT NULL,
  allowlisted_address_id UUID REFERENCES public.wallet_addresses(id) ON DELETE SET NULL,
  mfa_verified_at TIMESTAMPTZ NOT NULL,
  sanctions_check_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (sanctions_check_status IN ('pending', 'clear', 'flagged', 'blocked')),
  risk_score INTEGER NOT NULL DEFAULT 0 CHECK (risk_score >= 0 AND risk_score <= 100),
  status TEXT NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending', 'Under Review', 'Approved', 'Processing', 'Completed', 'Rejected', 'Failed')),
  rejection_reason TEXT,
  tx_hash TEXT UNIQUE,
  hold_ledger_transaction_id UUID REFERENCES public.ledger_transactions(id) ON DELETE RESTRICT,
  settlement_ledger_transaction_id UUID REFERENCES public.ledger_transactions(id) ON DELETE RESTRICT,
  reviewed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  processed_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_crypto_withdrawals_updated_at
  BEFORE UPDATE ON public.crypto_withdrawals
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_crypto_withdrawals_user ON public.crypto_withdrawals(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crypto_withdrawals_status ON public.crypto_withdrawals(status);

CREATE TABLE IF NOT EXISTS public.blockchain_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  network TEXT NOT NULL CHECK (network IN ('BEP20', 'TRC20')),
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  tx_hash TEXT NOT NULL,
  block_number BIGINT,
  block_timestamp TIMESTAMPTZ,
  from_address TEXT NOT NULL,
  to_address TEXT NOT NULL,
  token_contract TEXT NOT NULL,
  asset_symbol TEXT NOT NULL DEFAULT 'USDT',
  amount NUMERIC(36, 18) NOT NULL CHECK (amount >= 0),
  confirmations INTEGER NOT NULL DEFAULT 0 CHECK (confirmations >= 0),
  verified_on_chain BOOLEAN NOT NULL DEFAULT FALSE,
  verification_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  deposit_id UUID REFERENCES public.crypto_deposits(id) ON DELETE SET NULL,
  withdrawal_id UUID REFERENCES public.crypto_withdrawals(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (network, tx_hash)
);

CREATE TRIGGER trg_blockchain_transactions_updated_at
  BEFORE UPDATE ON public.blockchain_transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 21, 22, 23, 24. Referral Governance Tables
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referral_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.referrals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ancestor_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  descendant_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  level INTEGER NOT NULL CHECK (level BETWEEN 1 AND 7),
  referral_code_id UUID NOT NULL REFERENCES public.referral_codes(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (ancestor_user_id, descendant_user_id),
  CHECK (ancestor_user_id <> descendant_user_id)
);

CREATE INDEX IF NOT EXISTS idx_referrals_ancestor ON public.referrals(ancestor_user_id, level);
CREATE INDEX IF NOT EXISTS idx_referrals_descendant ON public.referrals(descendant_user_id);

CREATE TABLE IF NOT EXISTS public.referral_levels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  level INTEGER NOT NULL UNIQUE CHECK (level BETWEEN 1 AND 7),
  proposed_percentage NUMERIC(6, 4) NOT NULL CHECK (proposed_percentage >= 0),
  approved_percentage NUMERIC(6, 4) NOT NULL DEFAULT 0 CHECK (approved_percentage >= 0),
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  eligibility_rule TEXT NOT NULL DEFAULT 'verified_revenue_activity_only',
  legal_approved BOOLEAN NOT NULL DEFAULT FALSE,
  legal_approval_ref TEXT,
  funding_source_verified BOOLEAN NOT NULL DEFAULT FALSE,
  funding_source_description TEXT,
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT referral_level_activation_gate CHECK (
    NOT is_active OR (legal_approved = TRUE AND funding_source_verified = TRUE)
  )
);

CREATE TRIGGER trg_referral_levels_updated_at
  BEFORE UPDATE ON public.referral_levels
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.referral_rewards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  beneficiary_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  source_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  referral_id UUID NOT NULL REFERENCES public.referrals(id) ON DELETE RESTRICT,
  level INTEGER NOT NULL CHECK (level BETWEEN 1 AND 7),
  activity_reference_id TEXT NOT NULL,
  activity_type TEXT NOT NULL CHECK (activity_type IN ('approved_platform_fee_share', 'approved_revenue_distribution_share')),
  funding_source_account_id UUID NOT NULL REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
  funding_source_reference TEXT NOT NULL,
  base_eligible_amount NUMERIC(36, 18) NOT NULL CHECK (base_eligible_amount > 0),
  reward_rate_percent NUMERIC(6, 4) NOT NULL CHECK (reward_rate_percent >= 0),
  reward_amount NUMERIC(36, 18) NOT NULL CHECK (reward_amount >= 0),
  currency TEXT NOT NULL DEFAULT 'USDT',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'credited', 'reversed', 'suspended')),
  ledger_transaction_id UUID REFERENCES public.ledger_transactions(id) ON DELETE RESTRICT,
  reviewed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_referral_rewards_updated_at
  BEFORE UPDATE ON public.referral_rewards
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_referral_rewards_beneficiary ON public.referral_rewards(beneficiary_user_id, status);

-- ----------------------------------------------------------------------------
-- 25, 26. Notifications
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notification_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  channel TEXT NOT NULL CHECK (channel IN ('in_app', 'email', 'both')),
  subject_template TEXT NOT NULL,
  body_template TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_notification_templates_updated_at
  BEFORE UPDATE ON public.notification_templates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  template_code TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN (
    'auth', 'kyc', 'deposit', 'withdrawal', 'investment', 'distribution', 'referral', 'security', 'compliance'
  )),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  email_status TEXT NOT NULL DEFAULT 'skipped' CHECK (email_status IN ('skipped', 'queued', 'sent', 'failed')),
  email_sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at DESC);

-- ----------------------------------------------------------------------------
-- 27, 28, 29, 30, 31, 32. Governance, Compliance, Audit, Settings, Rates, Recon
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  action_type TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reason TEXT,
  previous_state JSONB,
  new_state JSONB,
  ip_address INET,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_actions_admin ON public.admin_actions(admin_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_actions_target ON public.admin_actions(target_type, target_id);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  actor_role TEXT NOT NULL,
  event_type TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address INET,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs(actor_user_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.prevent_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Audit and admin action logs are strictly append-only.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_admin_actions_immutable
  BEFORE UPDATE OR DELETE ON public.admin_actions
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_mutation();

CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_mutation();

CREATE TABLE IF NOT EXISTS public.compliance_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  alert_type TEXT NOT NULL CHECK (alert_type IN (
    'aml_velocity',
    'sanctions_match',
    'wrong_network_deposit',
    'underpayment_discrepancy',
    'suspicious_login',
    'withdrawal_anomaly',
    'referral_abuse',
    'restricted_jurisdiction'
  )),
  severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'investigating', 'resolved_clear', 'escalated_sar', 'dismissed')),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  related_resource_type TEXT,
  related_resource_id TEXT,
  sar_reference TEXT,
  assigned_to UUID REFERENCES public.users(id) ON DELETE SET NULL,
  resolved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  resolution_notes TEXT,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_compliance_alerts_updated_at
  BEFORE UPDATE ON public.compliance_alerts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_compliance_alerts_status ON public.compliance_alerts(status, severity);

CREATE TABLE IF NOT EXISTS public.platform_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_key TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL CHECK (category IN (
    'general', 'networks', 'deposits', 'withdrawals', 'fees', 'compliance', 'notifications', 'maintenance'
  )),
  setting_value JSONB NOT NULL,
  description TEXT NOT NULL,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_platform_settings_updated_at
  BEFORE UPDATE ON public.platform_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.exchange_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  base_currency TEXT NOT NULL,
  quote_currency TEXT NOT NULL,
  rate NUMERIC(36, 18) NOT NULL CHECK (rate > 0),
  source TEXT NOT NULL,
  effective_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (base_currency, quote_currency, effective_at)
);

CREATE TABLE IF NOT EXISTS public.reconciliation_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_type TEXT NOT NULL CHECK (run_type IN (
    'ledger_balance_invariant',
    'wallet_vs_ledger',
    'treasury_vs_liabilities',
    'blockchain_deposit_sync'
  )),
  currency TEXT NOT NULL DEFAULT 'USDT',
  status TEXT NOT NULL CHECK (status IN ('matched', 'discrepancy_detected', 'failed')),
  expected_total NUMERIC(36, 18) NOT NULL,
  actual_total NUMERIC(36, 18) NOT NULL,
  variance NUMERIC(36, 18) NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  initiated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reconciliation_records_created ON public.reconciliation_records(created_at DESC);
