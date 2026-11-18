-- ============================================================================
-- StrataVault Row Level Security (RLS) Policies
-- Migration 0002: Database-level User Isolation & Role-Based Admin Access
-- ============================================================================

-- Ensure auth.uid() exists in standalone PostgreSQL (Supabase provides auth.uid() natively)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'auth') THEN
    CREATE SCHEMA auth;
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION auth.uid()
      RETURNS UUID AS $inner$
        SELECT COALESCE(
          NULLIF(current_setting('app.current_user_id', true), '')::uuid,
          NULLIF((current_setting('request.jwt.claims', true)::jsonb ->> 'sub'), '')::uuid
        );
      $inner$ LANGUAGE sql STABLE;
    $fn$;
  END IF;
END $$;

-- Security Context Helpers (SECURITY DEFINER avoids infinite recursion in RLS)
CREATE OR REPLACE FUNCTION public.current_app_user_id()
RETURNS UUID AS $$
  SELECT COALESCE(
    NULLIF(current_setting('app.current_user_id', true), '')::uuid,
    auth.uid()
  );
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION public.is_system_context()
RETURNS BOOLEAN AS $$
  SELECT COALESCE(current_setting('app.is_system', true), 'false') = 'true';
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION public.current_user_has_role(allowed_roles TEXT[])
RETURNS BOOLEAN AS $$
DECLARE
  v_uid UUID;
BEGIN
  IF public.is_system_context() THEN
    RETURN TRUE;
  END IF;
  v_uid := public.current_app_user_id();
  IF v_uid IS NULL THEN
    RETURN FALSE;
  END IF;
  RETURN EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = v_uid
      AND r.code = ANY(allowed_roles)
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

-- Enable RLS across ALL tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_auth_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_kyc ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investment_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investment_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investment_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investment_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.distributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crypto_deposits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crypto_withdrawals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blockchain_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_levels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compliance_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exchange_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reconciliation_records ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- Users & Auth Policies
-- ----------------------------------------------------------------------------
CREATE POLICY users_select_own_or_admin ON public.users FOR SELECT
  USING (
    public.is_system_context()
    OR id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin', 'auditor'])
  );

CREATE POLICY users_system_write ON public.users FOR ALL
  USING (public.is_system_context())
  WITH CHECK (public.is_system_context());

CREATE POLICY user_profiles_select_own_or_admin ON public.user_profiles FOR SELECT
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin', 'auditor'])
  );

CREATE POLICY user_profiles_update_own_or_system ON public.user_profiles FOR UPDATE
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'compliance_officer'])
  )
  WITH CHECK (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'compliance_officer'])
  );

CREATE POLICY user_profiles_insert_system ON public.user_profiles FOR INSERT
  WITH CHECK (public.is_system_context() OR user_id = public.current_app_user_id());

CREATE POLICY user_sessions_own_or_admin ON public.user_sessions FOR SELECT
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'compliance_officer', 'support_admin', 'auditor'])
  );

CREATE POLICY user_sessions_manage_own_or_system ON public.user_sessions FOR ALL
  USING (public.is_system_context() OR user_id = public.current_app_user_id())
  WITH CHECK (public.is_system_context() OR user_id = public.current_app_user_id());

CREATE POLICY user_auth_tokens_system_only ON public.user_auth_tokens FOR ALL
  USING (public.is_system_context())
  WITH CHECK (public.is_system_context());

CREATE POLICY login_history_select_own_or_admin ON public.login_history FOR SELECT
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'compliance_officer', 'support_admin', 'auditor'])
  );

CREATE POLICY login_history_insert_system ON public.login_history FOR INSERT
  WITH CHECK (public.is_system_context());

CREATE POLICY user_kyc_select_own_or_admin ON public.user_kyc FOR SELECT
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'compliance_officer', 'auditor'])
  );

CREATE POLICY user_kyc_insert_own ON public.user_kyc FOR INSERT
  WITH CHECK (public.is_system_context() OR user_id = public.current_app_user_id());

CREATE POLICY user_kyc_update_admin_or_system ON public.user_kyc FOR UPDATE
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'compliance_officer']))
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'compliance_officer']));

-- ----------------------------------------------------------------------------
-- RBAC Catalog Policies
-- ----------------------------------------------------------------------------
CREATE POLICY roles_select_all ON public.roles FOR SELECT USING (TRUE);
CREATE POLICY permissions_select_admin_or_system ON public.permissions FOR SELECT
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin', 'auditor']));
CREATE POLICY role_permissions_select_admin_or_system ON public.role_permissions FOR SELECT
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin', 'auditor']));

CREATE POLICY user_roles_select_own_or_admin ON public.user_roles FOR SELECT
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'auditor'])
  );

CREATE POLICY user_roles_write_super_admin ON public.user_roles FOR ALL
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin']))
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin']));

-- ----------------------------------------------------------------------------
-- Investments Policies
-- ----------------------------------------------------------------------------
CREATE POLICY investment_products_select ON public.investment_products FOR SELECT
  USING (
    (status = 'active' AND is_active = TRUE)
    OR public.is_system_context()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin', 'auditor'])
  );

CREATE POLICY investment_products_write_admin ON public.investment_products FOR ALL
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer']))
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer']));

CREATE POLICY investment_applications_select ON public.investment_applications FOR SELECT
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin', 'auditor'])
  );

CREATE POLICY investment_applications_insert ON public.investment_applications FOR INSERT
  WITH CHECK (public.is_system_context() OR user_id = public.current_app_user_id());

CREATE POLICY investment_applications_update_admin ON public.investment_applications FOR UPDATE
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer']))
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer']));

CREATE POLICY investment_positions_select ON public.investment_positions FOR SELECT
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin', 'auditor'])
  );

CREATE POLICY investment_positions_write_system ON public.investment_positions FOR ALL
  USING (public.is_system_context())
  WITH CHECK (public.is_system_context());

CREATE POLICY investment_schedules_select ON public.investment_schedules FOR SELECT
  USING (
    public.is_system_context()
    OR EXISTS (
      SELECT 1 FROM public.investment_positions p
      WHERE p.id = position_id AND p.user_id = public.current_app_user_id()
    )
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'auditor'])
  );

CREATE POLICY investment_schedules_write_system ON public.investment_schedules FOR ALL
  USING (public.is_system_context())
  WITH CHECK (public.is_system_context());

CREATE POLICY distributions_select ON public.distributions FOR SELECT
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'auditor'])
  );

CREATE POLICY distributions_write_system ON public.distributions FOR ALL
  USING (public.is_system_context())
  WITH CHECK (public.is_system_context());

-- ----------------------------------------------------------------------------
-- Wallets, Deposits, Withdrawals, Blockchain Policies
-- ----------------------------------------------------------------------------
CREATE POLICY wallets_select ON public.wallets FOR SELECT
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin', 'auditor'])
  );

CREATE POLICY wallets_write_system ON public.wallets FOR ALL
  USING (public.is_system_context())
  WITH CHECK (public.is_system_context());

CREATE POLICY wallet_addresses_select ON public.wallet_addresses FOR SELECT
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin', 'auditor'])
  );

CREATE POLICY wallet_addresses_manage_own_or_system ON public.wallet_addresses FOR ALL
  USING (public.is_system_context() OR user_id = public.current_app_user_id())
  WITH CHECK (public.is_system_context() OR user_id = public.current_app_user_id());

CREATE POLICY crypto_deposits_select ON public.crypto_deposits FOR SELECT
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin', 'auditor'])
  );

CREATE POLICY crypto_deposits_insert_own_or_system ON public.crypto_deposits FOR INSERT
  WITH CHECK (public.is_system_context() OR user_id = public.current_app_user_id());

CREATE POLICY crypto_deposits_update_system_or_admin ON public.crypto_deposits FOR UPDATE
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer']))
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer']));

CREATE POLICY crypto_withdrawals_select ON public.crypto_withdrawals FOR SELECT
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin', 'auditor'])
  );

CREATE POLICY crypto_withdrawals_insert_own_or_system ON public.crypto_withdrawals FOR INSERT
  WITH CHECK (public.is_system_context() OR user_id = public.current_app_user_id());

CREATE POLICY crypto_withdrawals_update_admin_or_system ON public.crypto_withdrawals FOR UPDATE
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer']))
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer']));

CREATE POLICY blockchain_transactions_admin_or_system ON public.blockchain_transactions FOR SELECT
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'auditor']));

CREATE POLICY blockchain_transactions_write_system ON public.blockchain_transactions FOR ALL
  USING (public.is_system_context())
  WITH CHECK (public.is_system_context());

-- ----------------------------------------------------------------------------
-- Double-Entry Ledger Policies (Read own or Finance/Auditor; Write System Only)
-- ----------------------------------------------------------------------------
CREATE POLICY ledger_accounts_select ON public.ledger_accounts FOR SELECT
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'auditor'])
  );

CREATE POLICY ledger_accounts_write_system ON public.ledger_accounts FOR ALL
  USING (public.is_system_context())
  WITH CHECK (public.is_system_context());

CREATE POLICY ledger_transactions_select ON public.ledger_transactions FOR SELECT
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'auditor'])
  );

CREATE POLICY ledger_transactions_write_system ON public.ledger_transactions FOR ALL
  USING (public.is_system_context())
  WITH CHECK (public.is_system_context());

CREATE POLICY ledger_entries_select ON public.ledger_entries FOR SELECT
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'auditor'])
  );

CREATE POLICY ledger_entries_write_system ON public.ledger_entries FOR ALL
  USING (public.is_system_context())
  WITH CHECK (public.is_system_context());

-- ----------------------------------------------------------------------------
-- Referrals Policies
-- ----------------------------------------------------------------------------
CREATE POLICY referral_codes_select ON public.referral_codes FOR SELECT
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin', 'auditor'])
  );

CREATE POLICY referral_codes_write_system ON public.referral_codes FOR ALL
  USING (public.is_system_context())
  WITH CHECK (public.is_system_context());

CREATE POLICY referrals_select ON public.referrals FOR SELECT
  USING (
    public.is_system_context()
    OR ancestor_user_id = public.current_app_user_id()
    OR descendant_user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'auditor'])
  );

CREATE POLICY referrals_write_system_or_admin ON public.referrals FOR ALL
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'compliance_officer']))
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'compliance_officer']));

CREATE POLICY referral_levels_select ON public.referral_levels FOR SELECT USING (TRUE);
CREATE POLICY referral_levels_write_admin ON public.referral_levels FOR ALL
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'compliance_officer']))
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'compliance_officer']));

CREATE POLICY referral_rewards_select ON public.referral_rewards FOR SELECT
  USING (
    public.is_system_context()
    OR beneficiary_user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'auditor'])
  );

CREATE POLICY referral_rewards_write_system ON public.referral_rewards FOR ALL
  USING (public.is_system_context())
  WITH CHECK (public.is_system_context());

-- ----------------------------------------------------------------------------
-- Notifications, Audit, Compliance, Settings, Rates, Reconciliation
-- ----------------------------------------------------------------------------
CREATE POLICY notification_templates_select ON public.notification_templates FOR SELECT
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'support_admin']));

CREATE POLICY notification_templates_write ON public.notification_templates FOR ALL
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin']))
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin']));

CREATE POLICY notifications_select_own ON public.notifications FOR SELECT
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'support_admin', 'auditor'])
  );

CREATE POLICY notifications_update_own ON public.notifications FOR UPDATE
  USING (public.is_system_context() OR user_id = public.current_app_user_id())
  WITH CHECK (public.is_system_context() OR user_id = public.current_app_user_id());

CREATE POLICY notifications_insert_system ON public.notifications FOR INSERT
  WITH CHECK (public.is_system_context());

CREATE POLICY admin_actions_select ON public.admin_actions FOR SELECT
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'compliance_officer', 'auditor']));

CREATE POLICY admin_actions_insert ON public.admin_actions FOR INSERT
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin']));

CREATE POLICY audit_logs_select ON public.audit_logs FOR SELECT
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'compliance_officer', 'auditor']));

CREATE POLICY audit_logs_insert ON public.audit_logs FOR INSERT
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin']));

CREATE POLICY compliance_alerts_select ON public.compliance_alerts FOR SELECT
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'compliance_officer', 'auditor']));

CREATE POLICY compliance_alerts_write ON public.compliance_alerts FOR ALL
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'compliance_officer']))
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'compliance_officer']));

CREATE POLICY platform_settings_select ON public.platform_settings FOR SELECT
  USING (
    is_public = TRUE
    OR public.is_system_context()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin', 'auditor'])
  );

CREATE POLICY platform_settings_write ON public.platform_settings FOR ALL
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin']))
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin']));

CREATE POLICY exchange_rates_select ON public.exchange_rates FOR SELECT USING (TRUE);
CREATE POLICY exchange_rates_write ON public.exchange_rates FOR ALL
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin']))
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin']));

CREATE POLICY reconciliation_records_select ON public.reconciliation_records FOR SELECT
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'auditor']));

CREATE POLICY reconciliation_records_insert ON public.reconciliation_records FOR INSERT
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin']));

-- Grant permissions to runtime role stratavault_app if present
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stratavault_app') THEN
    GRANT USAGE ON SCHEMA public TO stratavault_app;
    GRANT USAGE ON SCHEMA auth TO stratavault_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO stratavault_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO stratavault_app;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO stratavault_app;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO stratavault_app;
  END IF;
END $$;
