-- ============================================================================
-- StrataVault 2-Wallet System (ROI & Referral Wallets) + Editable User ID
-- Migration 0007: member_id on users, roi_balance & referral_balance on wallets
-- ============================================================================

CREATE SEQUENCE IF NOT EXISTS public.user_member_id_seq
  START WITH 100001
  INCREMENT BY 1
  NO MAXVALUE
  CACHE 1;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS member_id TEXT;

UPDATE public.users
SET member_id = 'SV-' || nextval('public.user_member_id_seq')::text
WHERE member_id IS NULL;

ALTER TABLE public.users
  ALTER COLUMN member_id SET DEFAULT ('SV-' || nextval('public.user_member_id_seq')::text),
  ALTER COLUMN member_id SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_member_id_unique ON public.users(LOWER(member_id));

ALTER TABLE public.wallets
  ADD COLUMN IF NOT EXISTS roi_balance NUMERIC(36, 18) NOT NULL DEFAULT 0 CHECK (roi_balance >= 0),
  ADD COLUMN IF NOT EXISTS referral_balance NUMERIC(36, 18) NOT NULL DEFAULT 0 CHECK (referral_balance >= 0);

DROP VIEW IF EXISTS public.wallet_accounts;
CREATE VIEW public.wallet_accounts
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
  roi_balance,
  referral_balance,
  created_at,
  updated_at
FROM public.wallets;

ALTER TABLE public.ledger_accounts
  DROP CONSTRAINT IF EXISTS ledger_accounts_account_category_check;

ALTER TABLE public.ledger_accounts
  ADD CONSTRAINT ledger_accounts_account_category_check CHECK (
    account_category IN (
      'user_available',
      'user_pending',
      'user_restricted',
      'user_invested_principal',
      'user_roi_wallet',
      'user_referral_pending',
      'user_referral_available',
      'platform_treasury_bep20',
      'platform_treasury_trc20',
      'platform_fee_revenue',
      'platform_yield_funding_pool',
      'platform_referral_funding_pool',
      'platform_external_clearing',
      'platform_suspense'
    )
  );
