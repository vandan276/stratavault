-- ============================================================================
-- StrataVault Gateway RLS Policies Fix
-- Migration 0005: Grant system & admin write policies for gateway logs & txs
-- ============================================================================

CREATE POLICY crypto_withdrawal_txs_system_write ON public.crypto_withdrawal_transactions
  FOR ALL USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer']))
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer']));

CREATE POLICY crypto_transactions_system_write ON public.crypto_transactions
  FOR ALL USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer']))
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer']));

CREATE POLICY crypto_network_logs_system_write ON public.crypto_network_logs
  FOR ALL USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin']))
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin']));
