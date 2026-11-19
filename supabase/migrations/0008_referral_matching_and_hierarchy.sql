-- ============================================================================
-- Royalty 7 — Referral Matching System & Complete Hierarchy Management
-- Migration 0008: Closure Table, Eligible Activity, Configurable Matching
-- Rules & Progress, Qualification History, Reward Eligibility, Immutable
-- Reward Approvals, and Hierarchy Audit Trail
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Ensure 7-level proposed rates match governance specification (inactive by default)
-- ----------------------------------------------------------------------------
INSERT INTO public.referral_levels (
  level, proposed_percentage, approved_percentage, is_active,
  eligibility_rule, legal_approved, funding_source_verified
)
VALUES
  (1, 5.0000, 0.0000, FALSE, 'Requires active legal approval, verified independent revenue pool, and matching qualification.', FALSE, FALSE),
  (2, 3.0000, 0.0000, FALSE, 'Requires active legal approval, verified independent revenue pool, and matching qualification.', FALSE, FALSE),
  (3, 2.0000, 0.0000, FALSE, 'Requires active legal approval, verified independent revenue pool, and matching qualification.', FALSE, FALSE),
  (4, 1.0000, 0.0000, FALSE, 'Requires active legal approval, verified independent revenue pool, and matching qualification.', FALSE, FALSE),
  (5, 1.0000, 0.0000, FALSE, 'Requires active legal approval, verified independent revenue pool, and matching qualification.', FALSE, FALSE),
  (6, 0.5000, 0.0000, FALSE, 'Requires active legal approval, verified independent revenue pool, and matching qualification.', FALSE, FALSE),
  (7, 0.5000, 0.0000, FALSE, 'Requires active legal approval, verified independent revenue pool, and matching qualification.', FALSE, FALSE)
ON CONFLICT (level) DO NOTHING;

-- Additional lookup index on existing referrals table
CREATE INDEX IF NOT EXISTS idx_referrals_descendant_level
  ON public.referrals(descendant_user_id, level);

-- ----------------------------------------------------------------------------
-- 2. referral_closure (Arbitrary-Depth Hierarchy & Subtree Query Acceleration)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referral_closure (
  ancestor_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  descendant_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  depth INTEGER NOT NULL CHECK (depth >= 0),
  direct_branch_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (ancestor_user_id, descendant_user_id),
  CONSTRAINT referral_closure_depth_self_check CHECK (
    (depth = 0 AND ancestor_user_id = descendant_user_id AND direct_branch_user_id IS NULL)
    OR (depth > 0 AND ancestor_user_id <> descendant_user_id)
  )
);

CREATE INDEX IF NOT EXISTS idx_referral_closure_ancestor_depth
  ON public.referral_closure(ancestor_user_id, depth);
CREATE INDEX IF NOT EXISTS idx_referral_closure_descendant_depth
  ON public.referral_closure(descendant_user_id, depth);
CREATE INDEX IF NOT EXISTS idx_referral_closure_branch
  ON public.referral_closure(ancestor_user_id, direct_branch_user_id)
  WHERE depth >= 1;

-- Prevent circular relationships in referral_closure
CREATE OR REPLACE FUNCTION public.prevent_referral_closure_cycles()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.depth > 0 THEN
    IF NEW.ancestor_user_id = NEW.descendant_user_id THEN
      RAISE EXCEPTION 'Self-referral is strictly prohibited.';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM public.referral_closure
      WHERE ancestor_user_id = NEW.descendant_user_id
        AND descendant_user_id = NEW.ancestor_user_id
        AND depth > 0
    ) THEN
      RAISE EXCEPTION 'Circular referral relationship detected between % and %.', NEW.ancestor_user_id, NEW.descendant_user_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_referral_closure_no_cycles ON public.referral_closure;
CREATE TRIGGER trg_referral_closure_no_cycles
  BEFORE INSERT OR UPDATE ON public.referral_closure
  FOR EACH ROW EXECUTE FUNCTION public.prevent_referral_closure_cycles();

-- Prevent self-referrals, circular sponsor links, and unauthorized sponsor mutations on user_profiles
CREATE OR REPLACE FUNCTION public.guard_user_profile_sponsor_integrity()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.referred_by_user_id IS NOT NULL THEN
    IF NEW.referred_by_user_id = NEW.user_id THEN
      RAISE EXCEPTION 'Self-referral is strictly prohibited.';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.referral_closure
      WHERE ancestor_user_id = NEW.user_id
        AND descendant_user_id = NEW.referred_by_user_id
        AND depth > 0
    ) THEN
      RAISE EXCEPTION 'Circular referral hierarchy is strictly prohibited.';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE'
     AND OLD.referred_by_user_id IS NOT NULL
     AND NEW.referred_by_user_id IS DISTINCT FROM OLD.referred_by_user_id THEN
    IF COALESCE(current_setting('app.allow_sponsor_change', true), '') <> 'true' THEN
      RAISE EXCEPTION 'Unauthorized sponsor hierarchy modification blocked. Use audited Super Admin sponsor change workflow.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_user_profiles_sponsor_integrity ON public.user_profiles;
CREATE TRIGGER trg_user_profiles_sponsor_integrity
  BEFORE INSERT OR UPDATE OF referred_by_user_id ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_user_profile_sponsor_integrity();

-- Backfill referral_closure self-edges for all existing users
INSERT INTO public.referral_closure (ancestor_user_id, descendant_user_id, depth, direct_branch_user_id)
SELECT id, id, 0, NULL
FROM public.users
ON CONFLICT (ancestor_user_id, descendant_user_id) DO NOTHING;

-- Backfill full arbitrary-depth closure from user_profiles.referred_by_user_id
WITH RECURSIVE chain AS (
  SELECT
    p.referred_by_user_id AS ancestor_user_id,
    p.user_id AS descendant_user_id,
    1 AS depth,
    p.user_id AS direct_branch_user_id,
    ARRAY[p.referred_by_user_id, p.user_id] AS visited
  FROM public.user_profiles p
  WHERE p.referred_by_user_id IS NOT NULL
    AND p.referred_by_user_id <> p.user_id

  UNION ALL

  SELECT
    c.ancestor_user_id,
    child.user_id AS descendant_user_id,
    c.depth + 1 AS depth,
    c.direct_branch_user_id,
    c.visited || child.user_id
  FROM chain c
  JOIN public.user_profiles child ON child.referred_by_user_id = c.descendant_user_id
  WHERE NOT (child.user_id = ANY(c.visited))
    AND c.depth < 100
)
INSERT INTO public.referral_closure (ancestor_user_id, descendant_user_id, depth, direct_branch_user_id)
SELECT ancestor_user_id, descendant_user_id, depth, direct_branch_user_id
FROM chain
ON CONFLICT (ancestor_user_id, descendant_user_id) DO NOTHING;

-- Also backfill any legacy referrals rows if not already in referral_closure
INSERT INTO public.referral_closure (ancestor_user_id, descendant_user_id, depth, direct_branch_user_id)
SELECT
  r.ancestor_user_id,
  r.descendant_user_id,
  r.level,
  CASE WHEN r.level = 1 THEN r.descendant_user_id ELSE NULL END
FROM public.referrals r
WHERE r.ancestor_user_id <> r.descendant_user_id
ON CONFLICT (ancestor_user_id, descendant_user_id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. referral_activity (Approved Revenue-Generating Activity Ledger)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referral_activity (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  activity_reference_id TEXT NOT NULL UNIQUE,
  activity_type TEXT NOT NULL CHECK (activity_type IN (
    'approved_platform_fee_share',
    'approved_revenue_distribution_share',
    'approved_service_revenue',
    'verified_product_revenue'
  )),
  funding_source_reference TEXT NOT NULL,
  eligible_amount NUMERIC(36, 18) NOT NULL CHECK (eligible_amount > 0),
  currency TEXT NOT NULL DEFAULT 'USDT',
  status TEXT NOT NULL DEFAULT 'eligible' CHECK (status IN (
    'eligible',
    'pending_verification',
    'ineligible',
    'reversed'
  )),
  is_revenue_backed BOOLEAN NOT NULL DEFAULT TRUE CHECK (is_revenue_backed = TRUE),
  source_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  recorded_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reversed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reversed_at TIMESTAMPTZ,
  reversal_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_referral_activity_user_status
  ON public.referral_activity(user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_referral_activity_status_created
  ON public.referral_activity(status, created_at DESC);

DROP TRIGGER IF EXISTS trg_referral_activity_updated_at ON public.referral_activity;
CREATE TRIGGER trg_referral_activity_updated_at
  BEFORE UPDATE ON public.referral_activity
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. referral_matching_rules (Super Admin Configurable Matching Policy)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referral_matching_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_name TEXT NOT NULL UNIQUE,
  policy_mode TEXT NOT NULL DEFAULT 'cumulative' CHECK (policy_mode IN ('cumulative', 'per_level')),
  direct_counting_mode TEXT NOT NULL DEFAULT 'exclude_source_branches'
    CHECK (direct_counting_mode IN ('exclude_source_branches', 'all_eligible_directs')),
  ratio_direct_per_activity NUMERIC(10, 4) NOT NULL DEFAULT 1.0000 CHECK (ratio_direct_per_activity > 0),
  max_commission_level INTEGER NOT NULL DEFAULT 7 CHECK (max_commission_level BETWEEN 1 AND 7),
  require_active_direct BOOLEAN NOT NULL DEFAULT TRUE,
  require_kyc_direct BOOLEAN NOT NULL DEFAULT FALSE,
  require_email_verified_direct BOOLEAN NOT NULL DEFAULT FALSE,
  enforce_matching_for_payout BOOLEAN NOT NULL DEFAULT TRUE,
  max_reward_per_activity_usdt NUMERIC(36, 18)
    CHECK (max_reward_per_activity_usdt IS NULL OR max_reward_per_activity_usdt > 0),
  max_reward_per_user_daily_usdt NUMERIC(36, 18)
    CHECK (max_reward_per_user_daily_usdt IS NULL OR max_reward_per_user_daily_usdt > 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_referral_matching_rules_single_active
  ON public.referral_matching_rules(is_active)
  WHERE is_active = TRUE;

DROP TRIGGER IF EXISTS trg_referral_matching_rules_updated_at ON public.referral_matching_rules;
CREATE TRIGGER trg_referral_matching_rules_updated_at
  BEFORE UPDATE ON public.referral_matching_rules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.referral_matching_rules (
  rule_name,
  policy_mode,
  direct_counting_mode,
  ratio_direct_per_activity,
  max_commission_level,
  require_active_direct,
  require_kyc_direct,
  require_email_verified_direct,
  enforce_matching_for_payout,
  is_active,
  notes
)
VALUES (
  'default_royalty7_matching_policy',
  'cumulative',
  'exclude_source_branches',
  1.0000,
  7,
  TRUE,
  FALSE,
  FALSE,
  TRUE,
  TRUE,
  'Default Royalty 7 matching qualification policy: 1 additional eligible direct referral required per eligible downline revenue activity (cumulative across Levels 1-7; configurable to per-level mode by Super Admin).'
)
ON CONFLICT (rule_name) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 5. referral_matching_progress (Live Per-User Matching Qualification State)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referral_matching_progress (
  user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  rule_id UUID REFERENCES public.referral_matching_rules(id) ON DELETE SET NULL,
  policy_mode TEXT NOT NULL DEFAULT 'cumulative' CHECK (policy_mode IN ('cumulative', 'per_level')),
  total_direct_referrals INTEGER NOT NULL DEFAULT 0 CHECK (total_direct_referrals >= 0),
  eligible_direct_referral_count INTEGER NOT NULL DEFAULT 0 CHECK (eligible_direct_referral_count >= 0),
  total_downline_members INTEGER NOT NULL DEFAULT 0 CHECK (total_downline_members >= 0),
  eligible_downline_activity_count INTEGER NOT NULL DEFAULT 0 CHECK (eligible_downline_activity_count >= 0),
  matching_requirement INTEGER NOT NULL DEFAULT 0 CHECK (matching_requirement >= 0),
  additional_referrals_required INTEGER NOT NULL DEFAULT 0 CHECK (additional_referrals_required >= 0),
  matching_qualification_status TEXT NOT NULL DEFAULT 'Not Qualified' CHECK (matching_qualification_status IN (
    'Not Qualified',
    'Partially Qualified',
    'Qualified',
    'Under Review',
    'Suspended'
  )),
  manual_status_override TEXT CHECK (
    manual_status_override IS NULL OR manual_status_override IN ('Under Review', 'Suspended')
  ),
  manual_override_reason TEXT,
  manual_override_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  approved_reward_amount NUMERIC(36, 18) NOT NULL DEFAULT 0 CHECK (approved_reward_amount >= 0),
  pending_reward_amount NUMERIC(36, 18) NOT NULL DEFAULT 0 CHECK (pending_reward_amount >= 0),
  unqualified_reward_amount NUMERIC(36, 18) NOT NULL DEFAULT 0 CHECK (unqualified_reward_amount >= 0),
  level_breakdown JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_referral_matching_progress_status
  ON public.referral_matching_progress(matching_qualification_status);
CREATE INDEX IF NOT EXISTS idx_referral_matching_progress_activity
  ON public.referral_matching_progress(eligible_downline_activity_count);

DROP TRIGGER IF EXISTS trg_referral_matching_progress_updated_at ON public.referral_matching_progress;
CREATE TRIGGER trg_referral_matching_progress_updated_at
  BEFORE UPDATE ON public.referral_matching_progress
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. referral_qualifications (Qualification History Ledger)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referral_qualifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  rule_id UUID REFERENCES public.referral_matching_rules(id) ON DELETE SET NULL,
  policy_mode TEXT NOT NULL CHECK (policy_mode IN ('cumulative', 'per_level')),
  level INTEGER CHECK (level IS NULL OR level BETWEEN 1 AND 7),
  eligible_downline_activity_count INTEGER NOT NULL DEFAULT 0 CHECK (eligible_downline_activity_count >= 0),
  eligible_direct_referral_count INTEGER NOT NULL DEFAULT 0 CHECK (eligible_direct_referral_count >= 0),
  matching_requirement INTEGER NOT NULL DEFAULT 0 CHECK (matching_requirement >= 0),
  additional_referrals_required INTEGER NOT NULL DEFAULT 0 CHECK (additional_referrals_required >= 0),
  previous_status TEXT,
  qualification_status TEXT NOT NULL CHECK (qualification_status IN (
    'Not Qualified',
    'Partially Qualified',
    'Qualified',
    'Under Review',
    'Suspended'
  )),
  trigger_event TEXT NOT NULL,
  trigger_reference_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  recorded_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_referral_qualifications_user_created
  ON public.referral_qualifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_referral_qualifications_status
  ON public.referral_qualifications(qualification_status, created_at DESC);

-- ----------------------------------------------------------------------------
-- 7. Extend referral_rewards for Matching, Deduplication & Full Status Lifecycle
-- ----------------------------------------------------------------------------
ALTER TABLE public.referral_rewards
  ADD COLUMN IF NOT EXISTS activity_id UUID REFERENCES public.referral_activity(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS proposed_amount NUMERIC(36, 18) NOT NULL DEFAULT 0 CHECK (proposed_amount >= 0),
  ADD COLUMN IF NOT EXISTS matching_requirement INTEGER NOT NULL DEFAULT 0 CHECK (matching_requirement >= 0),
  ADD COLUMN IF NOT EXISTS matching_direct_count INTEGER NOT NULL DEFAULT 0 CHECK (matching_direct_count >= 0),
  ADD COLUMN IF NOT EXISTS matching_status TEXT NOT NULL DEFAULT 'Not Qualified',
  ADD COLUMN IF NOT EXISTS policy_mode TEXT NOT NULL DEFAULT 'cumulative',
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS reversal_reason TEXT;

-- Update status & matching_status check constraints safely
ALTER TABLE public.referral_rewards
  DROP CONSTRAINT IF EXISTS referral_rewards_status_check;

ALTER TABLE public.referral_rewards
  ADD CONSTRAINT referral_rewards_status_check CHECK (
    status IN ('pending', 'unqualified', 'approved', 'credited', 'rejected', 'reversed', 'suspended')
  );

ALTER TABLE public.referral_rewards
  DROP CONSTRAINT IF EXISTS referral_rewards_matching_status_check;

ALTER TABLE public.referral_rewards
  ADD CONSTRAINT referral_rewards_matching_status_check CHECK (
    matching_status IN ('Not Qualified', 'Partially Qualified', 'Qualified', 'Under Review', 'Suspended')
  );

ALTER TABLE public.referral_rewards
  DROP CONSTRAINT IF EXISTS referral_rewards_policy_mode_check;

ALTER TABLE public.referral_rewards
  ADD CONSTRAINT referral_rewards_policy_mode_check CHECK (
    policy_mode IN ('cumulative', 'per_level')
  );

-- Backfill proposed_amount on existing reward rows if 0
UPDATE public.referral_rewards
SET proposed_amount = reward_amount
WHERE proposed_amount = 0 AND reward_amount > 0;

-- Prevent duplicate reward calculations for the same beneficiary, activity reference, and level
CREATE UNIQUE INDEX IF NOT EXISTS idx_referral_rewards_dedupe
  ON public.referral_rewards(beneficiary_user_id, activity_reference_id, level);

CREATE INDEX IF NOT EXISTS idx_referral_rewards_status_created
  ON public.referral_rewards(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_referral_rewards_level_status
  ON public.referral_rewards(level, status);
CREATE INDEX IF NOT EXISTS idx_referral_rewards_activity_id
  ON public.referral_rewards(activity_id)
  WHERE activity_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 8. referral_reward_eligibility (Per-Reward Compliance & Matching Gate Check)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referral_reward_eligibility (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reward_id UUID NOT NULL UNIQUE REFERENCES public.referral_rewards(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  activity_id UUID REFERENCES public.referral_activity(id) ON DELETE SET NULL,
  level INTEGER NOT NULL CHECK (level BETWEEN 1 AND 7),
  policy_mode TEXT NOT NULL CHECK (policy_mode IN ('cumulative', 'per_level')),
  matching_requirement INTEGER NOT NULL DEFAULT 0 CHECK (matching_requirement >= 0),
  eligible_direct_count INTEGER NOT NULL DEFAULT 0 CHECK (eligible_direct_count >= 0),
  matching_status TEXT NOT NULL CHECK (matching_status IN (
    'Not Qualified',
    'Partially Qualified',
    'Qualified',
    'Under Review',
    'Suspended'
  )),
  funding_source_verified BOOLEAN NOT NULL DEFAULT FALSE,
  compliance_clear BOOLEAN NOT NULL DEFAULT FALSE,
  within_financial_limits BOOLEAN NOT NULL DEFAULT FALSE,
  is_eligible_for_payout BOOLEAN NOT NULL DEFAULT FALSE,
  ineligibility_reasons TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_referral_reward_eligibility_user
  ON public.referral_reward_eligibility(user_id, evaluated_at DESC);
CREATE INDEX IF NOT EXISTS idx_referral_reward_eligibility_payout
  ON public.referral_reward_eligibility(is_eligible_for_payout);

DROP TRIGGER IF EXISTS trg_referral_reward_eligibility_updated_at ON public.referral_reward_eligibility;
CREATE TRIGGER trg_referral_reward_eligibility_updated_at
  BEFORE UPDATE ON public.referral_reward_eligibility
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 9. referral_reward_approvals (Immutable Financial Approval Audit Trail)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referral_reward_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reward_id UUID NOT NULL REFERENCES public.referral_rewards(id) ON DELETE RESTRICT,
  beneficiary_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  decision TEXT NOT NULL CHECK (decision IN (
    'approved',
    'credited',
    'rejected',
    'reversed',
    'suspended',
    'under_review'
  )),
  previous_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  amount NUMERIC(36, 18) NOT NULL CHECK (amount >= 0),
  funding_source_reference TEXT NOT NULL,
  matching_status_at_decision TEXT NOT NULL,
  ledger_transaction_id UUID REFERENCES public.ledger_transactions(id) ON DELETE RESTRICT,
  decided_by UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_referral_reward_approvals_reward
  ON public.referral_reward_approvals(reward_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_referral_reward_approvals_beneficiary
  ON public.referral_reward_approvals(beneficiary_user_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_referral_reward_approvals_immutable ON public.referral_reward_approvals;
CREATE TRIGGER trg_referral_reward_approvals_immutable
  BEFORE UPDATE OR DELETE ON public.referral_reward_approvals
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_mutation();

-- ----------------------------------------------------------------------------
-- 10. referral_hierarchy_audit (Immutable Admin Hierarchy Access & Change Log)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referral_hierarchy_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  actor_role TEXT,
  action_type TEXT NOT NULL,
  target_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  previous_sponsor_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  new_sponsor_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  query_filters JSONB NOT NULL DEFAULT '{}'::jsonb,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_referral_hierarchy_audit_actor
  ON public.referral_hierarchy_audit(actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_referral_hierarchy_audit_target
  ON public.referral_hierarchy_audit(target_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_referral_hierarchy_audit_action
  ON public.referral_hierarchy_audit(action_type, created_at DESC);

DROP TRIGGER IF EXISTS trg_referral_hierarchy_audit_immutable ON public.referral_hierarchy_audit;
CREATE TRIGGER trg_referral_hierarchy_audit_immutable
  BEFORE UPDATE OR DELETE ON public.referral_hierarchy_audit
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_mutation();

-- ----------------------------------------------------------------------------
-- 11. Row-Level Security (RLS) & Runtime Role Grants
-- ----------------------------------------------------------------------------
ALTER TABLE public.referral_closure ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_activity ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_matching_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_matching_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_qualifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_reward_eligibility ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_reward_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_hierarchy_audit ENABLE ROW LEVEL SECURITY;

-- referral_closure policies
DROP POLICY IF EXISTS referral_closure_select ON public.referral_closure;
CREATE POLICY referral_closure_select ON public.referral_closure FOR SELECT
  USING (
    public.is_system_context()
    OR ancestor_user_id = public.current_app_user_id()
    OR descendant_user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin', 'auditor'])
  );

DROP POLICY IF EXISTS referral_closure_write ON public.referral_closure;
CREATE POLICY referral_closure_write ON public.referral_closure FOR ALL
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin']))
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin']));

-- referral_activity policies (users may only view own or authorized L1-L7 downline activity)
DROP POLICY IF EXISTS referral_activity_select ON public.referral_activity;
CREATE POLICY referral_activity_select ON public.referral_activity FOR SELECT
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR EXISTS (
      SELECT 1 FROM public.referral_closure c
      WHERE c.ancestor_user_id = public.current_app_user_id()
        AND c.descendant_user_id = referral_activity.user_id
        AND c.depth BETWEEN 1 AND 7
    )
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'auditor'])
  );

DROP POLICY IF EXISTS referral_activity_write ON public.referral_activity;
CREATE POLICY referral_activity_write ON public.referral_activity FOR ALL
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer']))
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer']));

-- referral_matching_rules policies
DROP POLICY IF EXISTS referral_matching_rules_select ON public.referral_matching_rules;
CREATE POLICY referral_matching_rules_select ON public.referral_matching_rules FOR SELECT
  USING (TRUE);

DROP POLICY IF EXISTS referral_matching_rules_write ON public.referral_matching_rules;
CREATE POLICY referral_matching_rules_write ON public.referral_matching_rules FOR ALL
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin']))
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin']));

-- referral_matching_progress policies
DROP POLICY IF EXISTS referral_matching_progress_select ON public.referral_matching_progress;
CREATE POLICY referral_matching_progress_select ON public.referral_matching_progress FOR SELECT
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin', 'auditor'])
  );

DROP POLICY IF EXISTS referral_matching_progress_write ON public.referral_matching_progress;
CREATE POLICY referral_matching_progress_write ON public.referral_matching_progress FOR ALL
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'compliance_officer']))
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'compliance_officer']));

-- referral_qualifications policies
DROP POLICY IF EXISTS referral_qualifications_select ON public.referral_qualifications;
CREATE POLICY referral_qualifications_select ON public.referral_qualifications FOR SELECT
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin', 'auditor'])
  );

DROP POLICY IF EXISTS referral_qualifications_write ON public.referral_qualifications;
CREATE POLICY referral_qualifications_write ON public.referral_qualifications FOR ALL
  USING (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'compliance_officer']))
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'compliance_officer']));

-- referral_reward_eligibility policies
DROP POLICY IF EXISTS referral_reward_eligibility_select ON public.referral_reward_eligibility;
CREATE POLICY referral_reward_eligibility_select ON public.referral_reward_eligibility FOR SELECT
  USING (
    public.is_system_context()
    OR user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'auditor'])
  );

DROP POLICY IF EXISTS referral_reward_eligibility_write ON public.referral_reward_eligibility;
CREATE POLICY referral_reward_eligibility_write ON public.referral_reward_eligibility FOR ALL
  USING (public.is_system_context())
  WITH CHECK (public.is_system_context());

-- referral_reward_approvals policies
DROP POLICY IF EXISTS referral_reward_approvals_select ON public.referral_reward_approvals;
CREATE POLICY referral_reward_approvals_select ON public.referral_reward_approvals FOR SELECT
  USING (
    public.is_system_context()
    OR beneficiary_user_id = public.current_app_user_id()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'auditor'])
  );

DROP POLICY IF EXISTS referral_reward_approvals_insert ON public.referral_reward_approvals;
CREATE POLICY referral_reward_approvals_insert ON public.referral_reward_approvals FOR INSERT
  WITH CHECK (public.is_system_context() OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer']));

-- referral_hierarchy_audit policies (strictly admin/auditor readable; zero regular user access)
DROP POLICY IF EXISTS referral_hierarchy_audit_select ON public.referral_hierarchy_audit;
CREATE POLICY referral_hierarchy_audit_select ON public.referral_hierarchy_audit FOR SELECT
  USING (
    public.is_system_context()
    OR public.current_user_has_role(ARRAY['super_admin', 'compliance_officer', 'auditor'])
  );

DROP POLICY IF EXISTS referral_hierarchy_audit_insert ON public.referral_hierarchy_audit;
CREATE POLICY referral_hierarchy_audit_insert ON public.referral_hierarchy_audit FOR INSERT
  WITH CHECK (
    public.is_system_context()
    OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin', 'auditor'])
  );

-- Seed initial matching progress rows for existing users
INSERT INTO public.referral_matching_progress (
  user_id,
  rule_id,
  policy_mode,
  total_direct_referrals,
  eligible_direct_referral_count,
  total_downline_members
)
SELECT
  u.id,
  (SELECT id FROM public.referral_matching_rules WHERE is_active = TRUE LIMIT 1),
  COALESCE((SELECT policy_mode FROM public.referral_matching_rules WHERE is_active = TRUE LIMIT 1), 'cumulative'),
  COALESCE((SELECT COUNT(*)::int FROM public.referral_closure c WHERE c.ancestor_user_id = u.id AND c.depth = 1), 0),
  COALESCE((
    SELECT COUNT(*)::int
    FROM public.referral_closure c
    JOIN public.users du ON du.id = c.descendant_user_id
    WHERE c.ancestor_user_id = u.id AND c.depth = 1 AND du.status = 'active'
  ), 0),
  COALESCE((SELECT COUNT(*)::int FROM public.referral_closure c WHERE c.ancestor_user_id = u.id AND c.depth >= 1), 0)
FROM public.users u
ON CONFLICT (user_id) DO NOTHING;

-- Grant permissions to runtime role stratavault_app if present
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stratavault_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO stratavault_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO stratavault_app;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO stratavault_app;
  END IF;
END $$;
