-- ============================================================================
-- StrataVault Inbuilt Crypto Payment Gateway Schema Extension
-- Migration 0004: Multi-Network Address Management, Listeners, Processors,
--                 Checkpoints, Withdrawal Signing & Gateway Audit Logs
-- ============================================================================

-- 1. Sequence for atomic HD BIP-32 deposit address derivation indices
CREATE SEQUENCE IF NOT EXISTS public.crypto_deposit_derivation_seq
  START WITH 1
  INCREMENT BY 1
  NO MAXVALUE
  CACHE 1;

-- 2. crypto_networks: Configured blockchain networks (BEP20, TRC20, future assets)
CREATE TABLE IF NOT EXISTS public.crypto_networks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9_]{2,20}$'),
  name TEXT NOT NULL,
  adapter_type TEXT NOT NULL CHECK (adapter_type IN ('evm', 'tron')),
  chain_id INTEGER NOT NULL DEFAULT 0,
  is_testnet BOOLEAN NOT NULL DEFAULT FALSE,
  native_symbol TEXT NOT NULL,
  rpc_url TEXT NOT NULL,
  rpc_fallback_url TEXT NOT NULL DEFAULT '',
  explorer_tx_url TEXT NOT NULL,
  explorer_address_url TEXT NOT NULL,
  required_confirmations INTEGER NOT NULL DEFAULT 15 CHECK (required_confirmations > 0),
  scan_batch_size INTEGER NOT NULL DEFAULT 50 CHECK (scan_batch_size >= 1 AND scan_batch_size <= 2000),
  reorg_rollback_blocks INTEGER NOT NULL DEFAULT 6 CHECK (reorg_rollback_blocks >= 1 AND reorg_rollback_blocks <= 100),
  treasury_address TEXT NOT NULL DEFAULT '',
  hd_xpub TEXT NOT NULL DEFAULT ''
    CHECK (
      hd_xpub = ''
      OR (
        hd_xpub !~* '^(xprv|tprv|yprv|zprv|L[0-9A-Za-z]|K[0-9A-Za-z])'
        AND hd_xpub ~ '^(xpub|tpub)[1-9A-HJ-NP-Za-km-z]{60,}$'
      )
    ),
  health_status TEXT NOT NULL DEFAULT 'unconfigured'
    CHECK (health_status IN ('healthy', 'degraded', 'down', 'unconfigured')),
  last_health_check_at TIMESTAMPTZ,
  last_latency_ms INTEGER,
  last_error TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_crypto_networks_updated_at
  BEFORE UPDATE ON public.crypto_networks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. crypto_tokens: Verified token contracts per blockchain network
CREATE TABLE IF NOT EXISTS public.crypto_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  network_code TEXT NOT NULL REFERENCES public.crypto_networks(code) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  name TEXT NOT NULL,
  contract_address TEXT NOT NULL,
  decimals INTEGER NOT NULL CHECK (decimals >= 0 AND decimals <= 36),
  min_deposit NUMERIC(36, 18) NOT NULL DEFAULT 10 CHECK (min_deposit > 0),
  max_deposit NUMERIC(36, 18) NOT NULL DEFAULT 1000000 CHECK (max_deposit >= min_deposit),
  underpayment_tolerance NUMERIC(36, 18) NOT NULL DEFAULT 0.5 CHECK (underpayment_tolerance >= 0),
  min_withdrawal NUMERIC(36, 18) NOT NULL DEFAULT 20 CHECK (min_withdrawal > 0),
  max_withdrawal NUMERIC(36, 18) NOT NULL DEFAULT 500000 CHECK (max_withdrawal >= min_withdrawal),
  withdrawal_fee NUMERIC(36, 18) NOT NULL DEFAULT 1 CHECK (withdrawal_fee >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (network_code, symbol)
);

CREATE TRIGGER trg_crypto_tokens_updated_at
  BEFORE UPDATE ON public.crypto_tokens
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. crypto_deposit_addresses: Custody & HD-derived address mapping (NO private keys)
CREATE TABLE IF NOT EXISTS public.crypto_deposit_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  network_code TEXT NOT NULL REFERENCES public.crypto_networks(code) ON DELETE CASCADE,
  token_symbol TEXT NOT NULL DEFAULT 'USDT',
  address TEXT NOT NULL,
  derivation_index BIGINT,
  derivation_path TEXT,
  address_source TEXT NOT NULL
    CHECK (address_source IN ('hd_xpub', 'custody_pool', 'treasury_shared')),
  public_key_hex TEXT,
  is_unique_per_user BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  assigned_at TIMESTAMPTZ,
  last_scanned_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_crypto_deposit_addresses_updated_at
  BEFORE UPDATE ON public.crypto_deposit_addresses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE UNIQUE INDEX IF NOT EXISTS idx_crypto_dep_addr_unique_addr
  ON public.crypto_deposit_addresses(network_code, LOWER(address))
  WHERE is_unique_per_user = TRUE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_crypto_dep_addr_user_net_tok
  ON public.crypto_deposit_addresses(user_id, network_code, token_symbol)
  WHERE user_id IS NOT NULL AND is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_crypto_dep_addr_scan
  ON public.crypto_deposit_addresses(network_code, is_active, address);

-- 5. crypto_deposit_requests: Internal gateway payment invoices & status lifecycle
CREATE TABLE IF NOT EXISTS public.crypto_deposit_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_reference TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  network_code TEXT NOT NULL REFERENCES public.crypto_networks(code) ON DELETE RESTRICT,
  token_symbol TEXT NOT NULL DEFAULT 'USDT',
  deposit_address_id UUID REFERENCES public.crypto_deposit_addresses(id) ON DELETE SET NULL,
  deposit_address TEXT NOT NULL,
  token_contract TEXT NOT NULL,
  expected_amount NUMERIC(36, 18) CHECK (expected_amount IS NULL OR expected_amount > 0),
  received_amount NUMERIC(36, 18) CHECK (received_amount IS NULL OR received_amount >= 0),
  confirmations INTEGER NOT NULL DEFAULT 0 CHECK (confirmations >= 0),
  required_confirmations INTEGER NOT NULL CHECK (required_confirmations > 0),
  status TEXT NOT NULL DEFAULT 'Created'
    CHECK (
      status IN (
        'Created',
        'Waiting for Payment',
        'Detected',
        'Confirming',
        'Confirmed',
        'Credited',
        'Expired',
        'Under Review',
        'Failed'
      )
    ),
  discrepancy_type TEXT NOT NULL DEFAULT 'none'
    CHECK (
      discrepancy_type IN (
        'none',
        'underpayment',
        'overpayment',
        'wrong_network',
        'wrong_contract',
        'duplicate_tx',
        'expired_payment',
        'compliance_hold',
        'suspicious'
      )
    ),
  tx_hash TEXT UNIQUE,
  from_address TEXT,
  block_number BIGINT,
  block_hash TEXT,
  reorg_detected BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  review_notes TEXT,
  reviewed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  ledger_transaction_id UUID REFERENCES public.ledger_transactions(id) ON DELETE RESTRICT,
  crypto_deposit_id UUID UNIQUE REFERENCES public.crypto_deposits(id) ON DELETE SET NULL,
  detected_at TIMESTAMPTZ,
  confirmed_at TIMESTAMPTZ,
  credited_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_crypto_deposit_requests_updated_at
  BEFORE UPDATE ON public.crypto_deposit_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_crypto_dep_req_user_created
  ON public.crypto_deposit_requests(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crypto_dep_req_status
  ON public.crypto_deposit_requests(status, network_code);
CREATE INDEX IF NOT EXISTS idx_crypto_dep_req_addr
  ON public.crypto_deposit_requests(network_code, LOWER(deposit_address), status);

-- 6. crypto_withdrawal_requests: Gateway withdrawal queue & approval tracking
CREATE TABLE IF NOT EXISTS public.crypto_withdrawal_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  withdrawal_id UUID NOT NULL UNIQUE REFERENCES public.crypto_withdrawals(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  network_code TEXT NOT NULL REFERENCES public.crypto_networks(code) ON DELETE RESTRICT,
  token_symbol TEXT NOT NULL DEFAULT 'USDT',
  amount NUMERIC(36, 18) NOT NULL CHECK (amount > 0),
  fee_amount NUMERIC(36, 18) NOT NULL DEFAULT 0 CHECK (fee_amount >= 0),
  net_amount NUMERIC(36, 18) NOT NULL CHECK (net_amount > 0),
  destination_address TEXT NOT NULL,
  sanctions_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (sanctions_status IN ('pending', 'clear', 'flagged', 'blocked')),
  risk_score INTEGER NOT NULL DEFAULT 0 CHECK (risk_score >= 0 AND risk_score <= 100),
  status TEXT NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending', 'Under Review', 'Approved', 'Processing', 'Completed', 'Rejected', 'Failed')),
  signing_status TEXT NOT NULL DEFAULT 'pending_approval'
    CHECK (
      signing_status IN (
        'pending_approval',
        'ready_for_signer',
        'signed_dispatched',
        'confirmed',
        'rejected',
        'failed'
      )
    ),
  approval_count INTEGER NOT NULL DEFAULT 0 CHECK (approval_count >= 0),
  required_approvals INTEGER NOT NULL DEFAULT 1 CHECK (required_approvals >= 1),
  approved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  signing_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_crypto_withdrawal_requests_updated_at
  BEFORE UPDATE ON public.crypto_withdrawal_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_crypto_wd_req_user ON public.crypto_withdrawal_requests(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crypto_wd_req_status ON public.crypto_withdrawal_requests(status, signing_status);

-- 7. crypto_withdrawal_transactions: Broadcasted outbound payout confirmations
CREATE TABLE IF NOT EXISTS public.crypto_withdrawal_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  withdrawal_request_id UUID NOT NULL REFERENCES public.crypto_withdrawal_requests(id) ON DELETE CASCADE,
  withdrawal_id UUID NOT NULL REFERENCES public.crypto_withdrawals(id) ON DELETE CASCADE,
  network_code TEXT NOT NULL REFERENCES public.crypto_networks(code) ON DELETE RESTRICT,
  tx_hash TEXT NOT NULL UNIQUE,
  block_number BIGINT,
  block_hash TEXT,
  confirmations INTEGER NOT NULL DEFAULT 0 CHECK (confirmations >= 0),
  required_confirmations INTEGER NOT NULL DEFAULT 15 CHECK (required_confirmations > 0),
  gas_fee_paid NUMERIC(36, 18) CHECK (gas_fee_paid IS NULL OR gas_fee_paid >= 0),
  broadcast_provider TEXT NOT NULL DEFAULT 'external_kms_webhook',
  status TEXT NOT NULL DEFAULT 'broadcasted'
    CHECK (status IN ('broadcasted', 'confirming', 'confirmed', 'failed')),
  raw_receipt JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  confirmed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_crypto_withdrawal_txs_updated_at
  BEFORE UPDATE ON public.crypto_withdrawal_transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. crypto_transactions: Unified normalized on-chain transfer event log
CREATE TABLE IF NOT EXISTS public.crypto_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  network_code TEXT NOT NULL REFERENCES public.crypto_networks(code) ON DELETE RESTRICT,
  token_symbol TEXT NOT NULL DEFAULT 'USDT',
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  tx_hash TEXT NOT NULL,
  log_index INTEGER NOT NULL DEFAULT 0 CHECK (log_index >= 0),
  block_number BIGINT,
  block_hash TEXT,
  block_timestamp TIMESTAMPTZ,
  from_address TEXT NOT NULL,
  to_address TEXT NOT NULL,
  token_contract TEXT NOT NULL,
  amount NUMERIC(36, 18) NOT NULL CHECK (amount >= 0),
  raw_amount_base_units TEXT,
  confirmations INTEGER NOT NULL DEFAULT 0 CHECK (confirmations >= 0),
  verified_on_chain BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'detected'
    CHECK (status IN ('detected', 'confirming', 'confirmed', 'reorged', 'failed')),
  deposit_request_id UUID REFERENCES public.crypto_deposit_requests(id) ON DELETE SET NULL,
  withdrawal_request_id UUID REFERENCES public.crypto_withdrawal_requests(id) ON DELETE SET NULL,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (network_code, tx_hash, log_index)
);

CREATE TRIGGER trg_crypto_transactions_updated_at
  BEFORE UPDATE ON public.crypto_transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_crypto_txs_to_addr
  ON public.crypto_transactions(network_code, LOWER(to_address), block_number DESC);
CREATE INDEX IF NOT EXISTS idx_crypto_txs_dep_req
  ON public.crypto_transactions(deposit_request_id);

-- 9. crypto_block_checkpoints: Persistent chain cursor & reorg rollback tracker
CREATE TABLE IF NOT EXISTS public.crypto_block_checkpoints (
  network_code TEXT PRIMARY KEY REFERENCES public.crypto_networks(code) ON DELETE CASCADE,
  last_scanned_block BIGINT NOT NULL DEFAULT 0 CHECK (last_scanned_block >= 0),
  last_scanned_block_hash TEXT,
  latest_chain_block BIGINT NOT NULL DEFAULT 0 CHECK (latest_chain_block >= 0),
  reorg_rollback_count INTEGER NOT NULL DEFAULT 0 CHECK (reorg_rollback_count >= 0),
  status TEXT NOT NULL DEFAULT 'idle' CHECK (status IN ('idle', 'scanning', 'error')),
  last_scan_at TIMESTAMPTZ,
  last_error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_crypto_block_checkpoints_updated_at
  BEFORE UPDATE ON public.crypto_block_checkpoints
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 10. crypto_network_logs: Operational listener, RPC health & reorg telemetry
CREATE TABLE IF NOT EXISTS public.crypto_network_logs (
  id BIGSERIAL PRIMARY KEY,
  network_code TEXT NOT NULL REFERENCES public.crypto_networks(code) ON DELETE CASCADE,
  log_type TEXT NOT NULL CHECK (log_type IN ('scan', 'rpc_health', 'reorg', 'tx_detected', 'error')),
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warn', 'error', 'critical')),
  block_number BIGINT,
  latency_ms INTEGER,
  message TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crypto_network_logs_created
  ON public.crypto_network_logs(network_code, created_at DESC);

-- 11. payment_audit_logs: Immutable gateway lifecycle audit trail
CREATE TABLE IF NOT EXISTS public.payment_audit_logs (
  id BIGSERIAL PRIMARY KEY,
  deposit_request_id UUID REFERENCES public.crypto_deposit_requests(id) ON DELETE SET NULL,
  withdrawal_request_id UUID REFERENCES public.crypto_withdrawal_requests(id) ON DELETE SET NULL,
  actor_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('user', 'admin', 'listener', 'processor', 'signer', 'system')),
  event_type TEXT NOT NULL,
  previous_status TEXT,
  new_status TEXT,
  tx_hash TEXT,
  amount NUMERIC(36, 18),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_audit_logs_dep
  ON public.payment_audit_logs(deposit_request_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_audit_logs_wd
  ON public.payment_audit_logs(withdrawal_request_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.prevent_payment_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Payment audit logs are append-only and immutable.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_payment_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.payment_audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_payment_audit_mutation();

-- 12. wallet_accounts: Relational view backed by public.wallets (zero duplicate balances)
CREATE OR REPLACE VIEW public.wallet_accounts
  WITH (security_invoker = true) AS
SELECT
  id,
  user_id,
  currency,
  available_balance,
  pending_balance,
  restricted_balance,
  invested_balance,
  approved_distributions_total,
  created_at,
  updated_at
FROM public.wallets;

-- ============================================================================
-- Row Level Security (RLS) for Gateway Tables
-- ============================================================================
ALTER TABLE public.crypto_networks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crypto_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crypto_deposit_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crypto_deposit_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crypto_withdrawal_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crypto_withdrawal_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crypto_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crypto_block_checkpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crypto_network_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_audit_logs ENABLE ROW LEVEL SECURITY;

-- Public/authenticated catalog visibility (without exposing admin secrets — columns are non-secret config)
CREATE POLICY crypto_networks_read_active ON public.crypto_networks
  FOR SELECT USING (
    is_active = TRUE
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'auditor'])
  );

CREATE POLICY crypto_networks_admin_write ON public.crypto_networks
  FOR ALL USING (public.current_user_has_role(ARRAY['super_admin', 'finance_admin']))
  WITH CHECK (public.current_user_has_role(ARRAY['super_admin', 'finance_admin']));

CREATE POLICY crypto_tokens_read_active ON public.crypto_tokens
  FOR SELECT USING (
    is_active = TRUE
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'auditor'])
  );

CREATE POLICY crypto_tokens_admin_write ON public.crypto_tokens
  FOR ALL USING (public.current_user_has_role(ARRAY['super_admin', 'finance_admin']))
  WITH CHECK (public.current_user_has_role(ARRAY['super_admin', 'finance_admin']));

-- User-owned deposit addresses & deposit requests
CREATE POLICY crypto_deposit_addresses_select ON public.crypto_deposit_addresses
  FOR SELECT USING (
    user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'auditor'])
  );

CREATE POLICY crypto_deposit_addresses_system_write ON public.crypto_deposit_addresses
  FOR ALL USING (public.current_user_has_role(ARRAY['super_admin', 'finance_admin']))
  WITH CHECK (public.current_user_has_role(ARRAY['super_admin', 'finance_admin']));

CREATE POLICY crypto_deposit_requests_select ON public.crypto_deposit_requests
  FOR SELECT USING (
    user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'auditor', 'support_admin'])
  );

CREATE POLICY crypto_deposit_requests_insert ON public.crypto_deposit_requests
  FOR INSERT WITH CHECK (
    user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin'])
  );

CREATE POLICY crypto_deposit_requests_admin_update ON public.crypto_deposit_requests
  FOR UPDATE USING (public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer']));

-- User-owned withdrawal requests & transactions
CREATE POLICY crypto_withdrawal_requests_select ON public.crypto_withdrawal_requests
  FOR SELECT USING (
    user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'auditor', 'support_admin'])
  );

CREATE POLICY crypto_withdrawal_requests_admin_write ON public.crypto_withdrawal_requests
  FOR ALL USING (public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer']))
  WITH CHECK (public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer']));

CREATE POLICY crypto_withdrawal_txs_select ON public.crypto_withdrawal_transactions
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.crypto_withdrawal_requests r
      WHERE r.id = withdrawal_request_id AND r.user_id = public.current_app_user_id()
    )
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'auditor'])
  );

CREATE POLICY crypto_transactions_select ON public.crypto_transactions
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.crypto_deposit_requests dr
      WHERE dr.id = deposit_request_id AND dr.user_id = public.current_app_user_id()
    )
    OR EXISTS (
      SELECT 1 FROM public.crypto_withdrawal_requests wr
      WHERE wr.id = withdrawal_request_id AND wr.user_id = public.current_app_user_id()
    )
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'auditor'])
  );

CREATE POLICY crypto_checkpoints_admin ON public.crypto_block_checkpoints
  FOR ALL USING (public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'auditor']))
  WITH CHECK (public.current_user_has_role(ARRAY['super_admin', 'finance_admin']));

CREATE POLICY crypto_network_logs_admin ON public.crypto_network_logs
  FOR SELECT USING (public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'auditor']));

CREATE POLICY payment_audit_logs_select ON public.payment_audit_logs
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.crypto_deposit_requests dr
      WHERE dr.id = deposit_request_id AND dr.user_id = public.current_app_user_id()
    )
    OR EXISTS (
      SELECT 1 FROM public.crypto_withdrawal_requests wr
      WHERE wr.id = withdrawal_request_id AND wr.user_id = public.current_app_user_id()
    )
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'auditor'])
  );

CREATE POLICY payment_audit_logs_system_insert ON public.payment_audit_logs
  FOR INSERT WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer']));
