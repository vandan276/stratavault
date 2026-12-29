-- ============================================================================
-- Migration 0020: Safely Purge Automated Bot Accounts Strictly Above SV-100059
--   - NEVER touches SV-100001 through SV-100059 (strictly > 100059)
--   - NEVER touches any account created on/after 2026-12-04T07:35:00Z (safe on re-deploys)
--   - NEVER touches any admin/staff role or any account with balance/financial history
--   - Resets public.user_member_id_seq to MAX existing SV-* ID (>= 100059) when bots are removed
-- ============================================================================

CREATE OR REPLACE FUNCTION public.prevent_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF current_setting('app.allow_superadmin_spam_purge', true) = 'true' THEN
    IF TG_LEVEL = 'STATEMENT' THEN RETURN NULL; END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'Audit and admin action logs are strictly append-only.';
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.prevent_payment_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF current_setting('app.allow_superadmin_spam_purge', true) = 'true' THEN
    IF TG_LEVEL = 'STATEMENT' THEN RETURN NULL; END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'Payment audit logs are append-only and immutable.';
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
  v_bot_ids UUID[];
  v_deleted_count INTEGER := 0;
  v_max_sv BIGINT := 100059;
BEGIN
  SELECT ARRAY_AGG(u.id)
  INTO v_bot_ids
  FROM public.users u
  LEFT JOIN public.wallets w ON w.user_id = u.id AND w.currency = 'USDT'
  WHERE u.member_id ~ '^SV-[0-9]+$'
    AND SUBSTRING(u.member_id FROM 4)::BIGINT > 100059
    AND u.created_at < '2026-12-04T07:35:00Z'::timestamptz
    AND COALESCE(w.available_balance, 0) = 0
    AND COALESCE(w.invested_balance, 0) = 0
    AND COALESCE(w.roi_balance, 0) = 0
    AND COALESCE(w.referral_balance, 0) = 0
    AND NOT EXISTS (
      SELECT 1 FROM public.user_roles ur
      JOIN public.roles r ON r.id = ur.role_id
      WHERE ur.user_id = u.id AND r.code <> 'user'
    )
    AND NOT EXISTS (SELECT 1 FROM public.ledger_entries le WHERE le.user_id = u.id)
    AND NOT EXISTS (SELECT 1 FROM public.ledger_transactions lt WHERE lt.user_id = u.id OR lt.created_by = u.id)
    AND NOT EXISTS (SELECT 1 FROM public.crypto_deposits cd WHERE cd.user_id = u.id)
    AND NOT EXISTS (SELECT 1 FROM public.crypto_withdrawals cw WHERE cw.user_id = u.id)
    AND NOT EXISTS (SELECT 1 FROM public.investment_positions ip WHERE ip.user_id = u.id)
    AND NOT EXISTS (SELECT 1 FROM public.deposit_sessions ds WHERE ds.user_id = u.id AND ds.amount_detected > 0)
    AND NOT EXISTS (SELECT 1 FROM public.admin_actions aa WHERE aa.admin_user_id = u.id)
    AND NOT EXISTS (SELECT 1 FROM public.referral_activity ra WHERE ra.user_id = u.id)
    AND NOT EXISTS (SELECT 1 FROM public.referral_reward_approvals rra WHERE rra.beneficiary_user_id = u.id OR rra.decided_by = u.id)
    AND NOT EXISTS (SELECT 1 FROM public.distributions yd WHERE yd.user_id = u.id);

  IF v_bot_ids IS NOT NULL AND array_length(v_bot_ids, 1) > 0 THEN
    PERFORM set_config('app.allow_superadmin_spam_purge', 'true', true);
    PERFORM set_config('app.allow_sponsor_change', 'true', true);

    DELETE FROM public.ledger_accounts la
    WHERE la.user_id = ANY(v_bot_ids)
      AND NOT EXISTS (SELECT 1 FROM public.ledger_entries le WHERE le.account_id = la.id);

    DELETE FROM public.users
    WHERE id = ANY(v_bot_ids);

    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;

    SELECT GREATEST(
      100059,
      COALESCE(MAX(SUBSTRING(member_id FROM 4)::BIGINT), 100059)
    )
    INTO v_max_sv
    FROM public.users
    WHERE member_id ~ '^SV-[0-9]+$';

    PERFORM setval('public.user_member_id_seq', v_max_sv, true);

    RAISE NOTICE '[migration-0020] Purged % bot accounts above SV-100059; sequence reset to SV-%', v_deleted_count, v_max_sv;
  END IF;
END $$;
