import type { PoolClient } from "pg";
import { withSystemContext } from "@/lib/db/pool";
import { d, gt, lt, pctOf, sub, sumDecimals, toDbNumeric } from "@/lib/math/decimal";
import {
  assertPoolHasSufficientFunds,
  getLedgerAccountBalance,
  getSystemLedgerAccountId,
  getUserLedgerAccountId,
  lockAndAdjustWallet,
  postLedgerTransaction,
} from "@/lib/ledger/engine";
import { recordAdminAction } from "@/lib/audit/logger";
import { dispatchNotification } from "@/lib/notifications/service";
import { AppError } from "@/lib/security/http";

export type MatchingPolicyMode = "cumulative" | "per_level";
export type DirectCountingMode = "exclude_source_branches" | "all_eligible_directs";
export type MatchingQualificationStatus =
  | "Not Qualified"
  | "Partially Qualified"
  | "Qualified"
  | "Under Review"
  | "Suspended";

export interface MatchingRuleConfig {
  id: string;
  ruleName: string;
  policyMode: MatchingPolicyMode;
  directCountingMode: DirectCountingMode;
  ratioDirectPerActivity: string;
  maxCommissionLevel: number;
  requireActiveDirect: boolean;
  requireKycDirect: boolean;
  requireEmailVerifiedDirect: boolean;
  enforceMatchingForPayout: boolean;
  maxRewardPerActivityUsdt: string | null;
  maxRewardPerUserDailyUsdt: string | null;
  isActive: boolean;
  notes: string | null;
  updatedAt: string;
}

export interface LevelMatchingBreakdown {
  level: number;
  eligibleActivityCount: number;
  matchingRequirement: number;
  eligibleDirectCount: number;
  additionalRequired: number;
  status: MatchingQualificationStatus;
}

export interface MatchingProgressSnapshot {
  userId: string;
  ruleId: string | null;
  policyMode: MatchingPolicyMode;
  directCountingMode: DirectCountingMode;
  totalDirectReferrals: number;
  eligibleDirectReferralCount: number;
  totalDownlineMembers: number;
  eligibleDownlineActivityCount: number;
  matchingRequirement: number;
  additionalReferralsRequired: number;
  matchingQualificationStatus: MatchingQualificationStatus;
  manualStatusOverride: "Under Review" | "Suspended" | null;
  manualOverrideReason: string | null;
  approvedRewardAmount: string;
  pendingRewardAmount: string;
  unqualifiedRewardAmount: string;
  levelBreakdown: LevelMatchingBreakdown[];
  lastCalculatedAt: string;
}

/**
 * Checks whether a user has genuinely deposited or invested a positive USDT amount.
 * Policy: An upline/referrer may ONLY earn referral commission if they themselves have
 * deposited or invested prior to the downline deposit/activity. If false, that commission
 * is permanently forfeited and never granted later.
 */
export async function hasUserDepositedOrInvested(
  client: PoolClient,
  userId: string
): Promise<boolean> {
  const res = await client.query<{ qualified: boolean }>(
    `SELECT (
       (
         to_regclass('public.deposit_sessions') IS NOT NULL
         AND EXISTS (
           SELECT 1
           FROM public.deposit_sessions
           WHERE user_id = $1
             AND status = 'PAID'
             AND amount_detected > 0
         )
       )
       OR EXISTS (
         SELECT 1
         FROM public.crypto_deposits
         WHERE user_id = $1
           AND status = 'Credited'
           AND COALESCE(received_amount, expected_amount, 0) > 0
       )
       OR EXISTS (
         SELECT 1
         FROM public.investment_positions
         WHERE user_id = $1
           AND principal_amount > 0
       )
       OR EXISTS (
         SELECT 1
         FROM public.ledger_transactions
         WHERE user_id = $1
           AND status = 'posted'
           AND amount > 0
           AND (
             transaction_type IN ('deposit_credited', 'investment_allocation')
             OR (
               transaction_type = 'adjustment'
               AND metadata->>'walletType' = 'available'
               AND metadata->>'operation' = 'add'
             )
           )
       )
     ) AS qualified`,
    [userId]
  );
  return Boolean(res.rows[0]?.qualified);
}

export async function logHierarchyAudit(
  client: PoolClient,
  input: {
    actorUserId?: string | null;
    actorRole?: string | null;
    actionType: string;
    targetUserId?: string | null;
    previousSponsorId?: string | null;
    newSponsorId?: string | null;
    queryFilters?: Record<string, unknown>;
    details?: Record<string, unknown>;
    ipAddress?: string | null;
  }
): Promise<void> {
  await client.query(
    `INSERT INTO public.referral_hierarchy_audit (
      actor_user_id, actor_role, action_type, target_user_id,
      previous_sponsor_id, new_sponsor_id, query_filters, details, ip_address
    ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)`,
    [
      input.actorUserId ?? null,
      input.actorRole ?? null,
      input.actionType,
      input.targetUserId ?? null,
      input.previousSponsorId ?? null,
      input.newSponsorId ?? null,
      JSON.stringify(input.queryFilters ?? {}),
      JSON.stringify(input.details ?? {}),
      input.ipAddress ?? null,
    ]
  );
}

export async function getActiveMatchingRule(client: PoolClient): Promise<MatchingRuleConfig> {
  const res = await client.query<{
    id: string;
    rule_name: string;
    policy_mode: MatchingPolicyMode;
    direct_counting_mode: DirectCountingMode;
    ratio_direct_per_activity: string;
    max_commission_level: number;
    require_active_direct: boolean;
    require_kyc_direct: boolean;
    require_email_verified_direct: boolean;
    enforce_matching_for_payout: boolean;
    max_reward_per_activity_usdt: string | null;
    max_reward_per_user_daily_usdt: string | null;
    is_active: boolean;
    notes: string | null;
    updated_at: string;
  }>(
    `SELECT
       id, rule_name, policy_mode, direct_counting_mode,
       ratio_direct_per_activity::text, max_commission_level,
       require_active_direct, require_kyc_direct, require_email_verified_direct,
       enforce_matching_for_payout,
       max_reward_per_activity_usdt::text,
       max_reward_per_user_daily_usdt::text,
       is_active, notes, updated_at::text
     FROM public.referral_matching_rules
     WHERE is_active = TRUE
     ORDER BY updated_at DESC
     LIMIT 1`
  );

  const row = res.rows[0];
  if (!row) {
    // Ensure a fallback rule exists if none active
    const created = await client.query<{
      id: string;
      rule_name: string;
      policy_mode: MatchingPolicyMode;
      direct_counting_mode: DirectCountingMode;
      ratio_direct_per_activity: string;
      max_commission_level: number;
      require_active_direct: boolean;
      require_kyc_direct: boolean;
      require_email_verified_direct: boolean;
      enforce_matching_for_payout: boolean;
      max_reward_per_activity_usdt: string | null;
      max_reward_per_user_daily_usdt: string | null;
      is_active: boolean;
      notes: string | null;
      updated_at: string;
    }>(
      `INSERT INTO public.referral_matching_rules (
        rule_name, policy_mode, direct_counting_mode, ratio_direct_per_activity, is_active
      ) VALUES ('default_royalty7_matching_policy', 'cumulative', 'exclude_source_branches', 1.0000, TRUE)
      ON CONFLICT (rule_name) DO UPDATE SET is_active = TRUE
      RETURNING id, rule_name, policy_mode, direct_counting_mode,
        ratio_direct_per_activity::text, max_commission_level,
        require_active_direct, require_kyc_direct, require_email_verified_direct,
        enforce_matching_for_payout,
        max_reward_per_activity_usdt::text,
        max_reward_per_user_daily_usdt::text,
        is_active, notes, updated_at::text`
    );
    const f = created.rows[0]!;
    return {
      id: f.id,
      ruleName: f.rule_name,
      policyMode: f.policy_mode,
      directCountingMode: f.direct_counting_mode,
      ratioDirectPerActivity: f.ratio_direct_per_activity,
      maxCommissionLevel: f.max_commission_level,
      requireActiveDirect: f.require_active_direct,
      requireKycDirect: f.require_kyc_direct,
      requireEmailVerifiedDirect: f.require_email_verified_direct,
      enforceMatchingForPayout: f.enforce_matching_for_payout,
      maxRewardPerActivityUsdt: f.max_reward_per_activity_usdt,
      maxRewardPerUserDailyUsdt: f.max_reward_per_user_daily_usdt,
      isActive: f.is_active,
      notes: f.notes,
      updatedAt: f.updated_at,
    };
  }

  return {
    id: row.id,
    ruleName: row.rule_name,
    policyMode: row.policy_mode,
    directCountingMode: row.direct_counting_mode,
    ratioDirectPerActivity: row.ratio_direct_per_activity,
    maxCommissionLevel: row.max_commission_level,
    requireActiveDirect: row.require_active_direct,
    requireKycDirect: row.require_kyc_direct,
    requireEmailVerifiedDirect: row.require_email_verified_direct,
    enforceMatchingForPayout: row.enforce_matching_for_payout,
    maxRewardPerActivityUsdt: row.max_reward_per_activity_usdt,
    maxRewardPerUserDailyUsdt: row.max_reward_per_user_daily_usdt,
    isActive: row.is_active,
    notes: row.notes,
    updatedAt: row.updated_at,
  };
}

function resolveMatchingStatus(params: {
  userStatus: string;
  manualOverride: "Under Review" | "Suspended" | null;
  requirement: number;
  eligibleDirects: number;
}): MatchingQualificationStatus {
  if (params.userStatus === "suspended" || params.userStatus === "closed" || params.userStatus === "locked") {
    return "Suspended";
  }
  if (params.manualOverride === "Suspended") return "Suspended";
  if (params.manualOverride === "Under Review") return "Under Review";
  if (params.requirement <= 0) {
    return "Not Qualified";
  }
  if (params.eligibleDirects >= params.requirement) {
    return "Qualified";
  }
  if (params.eligibleDirects > 0) {
    return "Partially Qualified";
  }
  return "Not Qualified";
}

export async function recalculateUserMatchingQualification(
  client: PoolClient,
  userId: string,
  options?: {
    triggerEvent?: string;
    triggerReferenceId?: string | null;
    recordedBy?: string | null;
    recordHistory?: boolean;
  }
): Promise<MatchingProgressSnapshot> {
  const rule = await getActiveMatchingRule(client);
  const ratio = Number(rule.ratioDirectPerActivity) || 1;

  const userRes = await client.query<{ status: string }>(
    `SELECT status FROM public.users WHERE id = $1`,
    [userId]
  );
  const userStatus = userRes.rows[0]?.status ?? "active";

  const prevRes = await client.query<{
    matching_qualification_status: MatchingQualificationStatus;
    manual_status_override: "Under Review" | "Suspended" | null;
    manual_override_reason: string | null;
  }>(
    `SELECT matching_qualification_status, manual_status_override, manual_override_reason
     FROM public.referral_matching_progress
     WHERE user_id = $1`,
    [userId]
  );
  const prevRow = prevRes.rows[0];
  const previousStatus = prevRow?.matching_qualification_status ?? null;
  const manualOverride = prevRow?.manual_status_override ?? null;
  const manualOverrideReason = prevRow?.manual_override_reason ?? null;

  // 1. Direct referrals (depth = 1) with eligibility attributes
  const directsRes = await client.query<{
    descendant_user_id: string;
    status: string;
    email_verified: boolean;
    kyc_status: string;
  }>(
    `SELECT
       c.descendant_user_id,
       u.status,
       u.email_verified,
       COALESCE(p.kyc_status, 'unverified') AS kyc_status
     FROM public.referral_closure c
     JOIN public.users u ON u.id = c.descendant_user_id
     LEFT JOIN public.user_profiles p ON p.user_id = u.id
     WHERE c.ancestor_user_id = $1
       AND c.depth = 1`,
    [userId]
  );

  const totalDirectReferrals = directsRes.rows.length;
  const baseEligibleDirectIds = new Set<string>();
  for (const dir of directsRes.rows) {
    if (rule.requireActiveDirect && dir.status !== "active" && dir.status !== "pending_verification") {
      continue;
    }
    if (rule.requireActiveDirect && (dir.status === "suspended" || dir.status === "locked" || dir.status === "closed")) {
      continue;
    }
    if (rule.requireEmailVerifiedDirect && !dir.email_verified) {
      continue;
    }
    if (rule.requireKycDirect && dir.kyc_status !== "verified") {
      continue;
    }
    baseEligibleDirectIds.add(dir.descendant_user_id);
  }

  // 2. Total downline members across arbitrary depth (depth >= 1)
  const downlineCountRes = await client.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total
     FROM public.referral_closure
     WHERE ancestor_user_id = $1 AND depth >= 1`,
    [userId]
  );
  const totalDownlineMembers = downlineCountRes.rows[0]?.total ?? 0;

  // 3. Eligible revenue-backed downline activities (status = 'eligible' ONLY — reversed/ineligible strictly excluded)
  const activitiesRes = await client.query<{
    id: string;
    user_id: string;
    level: number;
    direct_branch_user_id: string | null;
  }>(
    `SELECT
       ra.id,
       ra.user_id,
       c.depth AS level,
       c.direct_branch_user_id
     FROM public.referral_activity ra
     JOIN public.referral_closure c
       ON c.descendant_user_id = ra.user_id
      AND c.ancestor_user_id = $1
      AND c.depth BETWEEN 1 AND $2
     WHERE ra.status = 'eligible'
       AND ra.is_revenue_backed = TRUE`,
    [userId, rule.maxCommissionLevel]
  );

  const allActivities = activitiesRes.rows;

  const countEligibleDirectsForActivities = (
    scopedActivities: Array<{ direct_branch_user_id: string | null }>
  ): number => {
    if (rule.directCountingMode === "all_eligible_directs" || scopedActivities.length === 0) {
      return baseEligibleDirectIds.size;
    }
    const activeOriginBranches = new Set<string>();
    for (const act of scopedActivities) {
      if (act.direct_branch_user_id) {
        activeOriginBranches.add(act.direct_branch_user_id);
      }
    }
    let count = 0;
    for (const id of baseEligibleDirectIds) {
      if (!activeOriginBranches.has(id)) {
        count += 1;
      }
    }
    return count;
  };

  // Build explicit per-level breakdown (L1..L7)
  const levelBreakdown: LevelMatchingBreakdown[] = [];
  for (let lvl = 1; lvl <= 7; lvl++) {
    const lvlActs = allActivities.filter((a) => a.level === lvl);
    const lvlCount = lvlActs.length;
    const lvlReq = lvlCount > 0 ? Math.ceil(lvlCount * ratio) : 0;
    const lvlEligibleDirects = countEligibleDirectsForActivities(lvlActs);
    const lvlAdditional = Math.max(0, lvlReq - lvlEligibleDirects);
    const lvlStatus = resolveMatchingStatus({
      userStatus,
      manualOverride,
      requirement: lvlReq,
      eligibleDirects: lvlEligibleDirects,
    });
    levelBreakdown.push({
      level: lvl,
      eligibleActivityCount: lvlCount,
      matchingRequirement: lvlReq,
      eligibleDirectCount: lvlEligibleDirects,
      additionalRequired: lvlAdditional,
      status: lvlStatus,
    });
  }

  // Evaluate overall requirement strictly according to configured policy_mode (never silently mix)
  const eligibleDownlineActivityCount = allActivities.length;
  let matchingRequirement = 0;
  let eligibleDirectReferralCount = 0;
  let additionalReferralsRequired = 0;
  let matchingQualificationStatus: MatchingQualificationStatus = "Not Qualified";

  if (rule.policyMode === "cumulative") {
    matchingRequirement =
      eligibleDownlineActivityCount > 0
        ? Math.ceil(eligibleDownlineActivityCount * ratio)
        : 0;
    eligibleDirectReferralCount = countEligibleDirectsForActivities(allActivities);
    additionalReferralsRequired = Math.max(0, matchingRequirement - eligibleDirectReferralCount);
    matchingQualificationStatus = resolveMatchingStatus({
      userStatus,
      manualOverride,
      requirement: matchingRequirement,
      eligibleDirects: eligibleDirectReferralCount,
    });
  } else {
    // per_level: evaluate each commission level independently
    const activeLevels = levelBreakdown.filter((l) => l.eligibleActivityCount > 0);
    eligibleDirectReferralCount = countEligibleDirectsForActivities(allActivities);
    matchingRequirement = activeLevels.reduce((max, l) => Math.max(max, l.matchingRequirement), 0);
    additionalReferralsRequired = activeLevels.reduce(
      (max, l) => Math.max(max, l.additionalRequired),
      0
    );

    if (userStatus === "suspended" || userStatus === "closed" || userStatus === "locked" || manualOverride === "Suspended") {
      matchingQualificationStatus = "Suspended";
    } else if (manualOverride === "Under Review") {
      matchingQualificationStatus = "Under Review";
    } else if (activeLevels.length === 0) {
      matchingQualificationStatus = "Not Qualified";
    } else if (activeLevels.every((l) => l.status === "Qualified")) {
      matchingQualificationStatus = "Qualified";
    } else if (activeLevels.some((l) => l.status === "Qualified" || l.status === "Partially Qualified")) {
      matchingQualificationStatus = "Partially Qualified";
    } else {
      matchingQualificationStatus = "Not Qualified";
    }
  }

  // Sync open rewards ('pending' <-> 'unqualified') for this user without ever auto-paying
  const openRewardsRes = await client.query<{
    id: string;
    level: number;
    status: string;
    activity_id: string | null;
  }>(
    `SELECT id, level, status, activity_id
     FROM public.referral_rewards
     WHERE beneficiary_user_id = $1
       AND status IN ('pending', 'unqualified')`,
    [userId]
  );

  for (const rw of openRewardsRes.rows) {
    const levelInfo = levelBreakdown.find((l) => l.level === rw.level);
    const rwMatchingStatus =
      rule.policyMode === "per_level" && levelInfo
        ? levelInfo.status
        : matchingQualificationStatus;
    const rwReq =
      rule.policyMode === "per_level" && levelInfo
        ? levelInfo.matchingRequirement
        : matchingRequirement;
    const rwDirects =
      rule.policyMode === "per_level" && levelInfo
        ? levelInfo.eligibleDirectCount
        : eligibleDirectReferralCount;

    const nextRewardStatus =
      !rule.enforceMatchingForPayout || rwMatchingStatus === "Qualified"
        ? "pending"
        : "unqualified";

    await client.query(
      `UPDATE public.referral_rewards
       SET status = $1,
           matching_requirement = $2,
           matching_direct_count = $3,
           matching_status = $4,
           policy_mode = $5
       WHERE id = $6`,
      [nextRewardStatus, rwReq, rwDirects, rwMatchingStatus, rule.policyMode, rw.id]
    );

    await evaluateRewardEligibility(client, rw.id, {
      rule,
      matchingStatus: rwMatchingStatus,
      matchingRequirement: rwReq,
      eligibleDirectCount: rwDirects,
    });
  }

  // Compute reward financial totals for this user
  const rewardTotalsRes = await client.query<{
    approved_total: string;
    pending_total: string;
    unqualified_total: string;
  }>(
    `SELECT
       COALESCE(SUM(reward_amount) FILTER (WHERE status IN ('approved', 'credited')), 0)::text AS approved_total,
       COALESCE(SUM(reward_amount) FILTER (WHERE status = 'pending'), 0)::text AS pending_total,
       COALESCE(SUM(reward_amount) FILTER (WHERE status = 'unqualified'), 0)::text AS unqualified_total
     FROM public.referral_rewards
     WHERE beneficiary_user_id = $1`,
    [userId]
  );
  const totals = rewardTotalsRes.rows[0] ?? {
    approved_total: "0",
    pending_total: "0",
    unqualified_total: "0",
  };

  const upsertRes = await client.query<{ last_calculated_at: string }>(
    `INSERT INTO public.referral_matching_progress (
      user_id, rule_id, policy_mode,
      total_direct_referrals, eligible_direct_referral_count, total_downline_members,
      eligible_downline_activity_count, matching_requirement, additional_referrals_required,
      matching_qualification_status,
      approved_reward_amount, pending_reward_amount, unqualified_reward_amount,
      level_breakdown, last_calculated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, NOW())
    ON CONFLICT (user_id) DO UPDATE SET
      rule_id = EXCLUDED.rule_id,
      policy_mode = EXCLUDED.policy_mode,
      total_direct_referrals = EXCLUDED.total_direct_referrals,
      eligible_direct_referral_count = EXCLUDED.eligible_direct_referral_count,
      total_downline_members = EXCLUDED.total_downline_members,
      eligible_downline_activity_count = EXCLUDED.eligible_downline_activity_count,
      matching_requirement = EXCLUDED.matching_requirement,
      additional_referrals_required = EXCLUDED.additional_referrals_required,
      matching_qualification_status = EXCLUDED.matching_qualification_status,
      approved_reward_amount = EXCLUDED.approved_reward_amount,
      pending_reward_amount = EXCLUDED.pending_reward_amount,
      unqualified_reward_amount = EXCLUDED.unqualified_reward_amount,
      level_breakdown = EXCLUDED.level_breakdown,
      last_calculated_at = NOW()
    RETURNING last_calculated_at::text`,
    [
      userId,
      rule.id,
      rule.policyMode,
      totalDirectReferrals,
      eligibleDirectReferralCount,
      totalDownlineMembers,
      eligibleDownlineActivityCount,
      matchingRequirement,
      additionalReferralsRequired,
      matchingQualificationStatus,
      toDbNumeric(totals.approved_total, 18),
      toDbNumeric(totals.pending_total, 18),
      toDbNumeric(totals.unqualified_total, 18),
      JSON.stringify(levelBreakdown),
    ]
  );

  const shouldRecordHistory =
    options?.recordHistory !== false &&
    (Boolean(options?.triggerEvent) || previousStatus !== matchingQualificationStatus);

  if (shouldRecordHistory) {
    await client.query(
      `INSERT INTO public.referral_qualifications (
        user_id, rule_id, policy_mode, level,
        eligible_downline_activity_count, eligible_direct_referral_count,
        matching_requirement, additional_referrals_required,
        previous_status, qualification_status,
        trigger_event, trigger_reference_id, details, recorded_by
      ) VALUES ($1, $2, $3, NULL, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13)`,
      [
        userId,
        rule.id,
        rule.policyMode,
        eligibleDownlineActivityCount,
        eligibleDirectReferralCount,
        matchingRequirement,
        additionalReferralsRequired,
        previousStatus,
        matchingQualificationStatus,
        options?.triggerEvent ?? "recalculation",
        options?.triggerReferenceId ?? null,
        JSON.stringify({
          directCountingMode: rule.directCountingMode,
          ratioDirectPerActivity: rule.ratioDirectPerActivity,
          totalDirectReferrals,
          levelBreakdown,
        }),
        options?.recordedBy ?? null,
      ]
    );
  }

  return {
    userId,
    ruleId: rule.id,
    policyMode: rule.policyMode,
    directCountingMode: rule.directCountingMode,
    totalDirectReferrals,
    eligibleDirectReferralCount,
    totalDownlineMembers,
    eligibleDownlineActivityCount,
    matchingRequirement,
    additionalReferralsRequired,
    matchingQualificationStatus,
    manualStatusOverride: manualOverride,
    manualOverrideReason,
    approvedRewardAmount: d(totals.approved_total).toFixed(2),
    pendingRewardAmount: d(totals.pending_total).toFixed(2),
    unqualifiedRewardAmount: d(totals.unqualified_total).toFixed(2),
    levelBreakdown,
    lastCalculatedAt: upsertRes.rows[0]!.last_calculated_at,
  };
}

export async function evaluateRewardEligibility(
  client: PoolClient,
  rewardId: string,
  precomputed?: {
    rule?: MatchingRuleConfig;
    matchingStatus?: MatchingQualificationStatus;
    matchingRequirement?: number;
    eligibleDirectCount?: number;
  }
): Promise<{
  isEligibleForPayout: boolean;
  reasons: string[];
  matchingStatus: MatchingQualificationStatus;
}> {
  const rule = precomputed?.rule ?? (await getActiveMatchingRule(client));

  const rwRes = await client.query<{
    id: string;
    beneficiary_user_id: string;
    activity_id: string | null;
    level: number;
    reward_amount: string;
    matching_requirement: number;
    matching_direct_count: number;
    matching_status: MatchingQualificationStatus;
    activity_status: string | null;
    user_status: string;
    jurisdiction_status: string | null;
    level_active: boolean;
    level_legal_approved: boolean;
    level_funding_verified: boolean;
  }>(
    `SELECT
       r.id, r.beneficiary_user_id, r.activity_id, r.level, r.reward_amount::text,
       r.matching_requirement, r.matching_direct_count, r.matching_status,
       ra.status AS activity_status,
       u.status AS user_status,
       p.jurisdiction_status,
       COALESCE(rl.is_active, FALSE) AS level_active,
       COALESCE(rl.legal_approved, FALSE) AS level_legal_approved,
       COALESCE(rl.funding_source_verified, FALSE) AS level_funding_verified
     FROM public.referral_rewards r
     JOIN public.users u ON u.id = r.beneficiary_user_id
     LEFT JOIN public.user_profiles p ON p.user_id = r.beneficiary_user_id
     LEFT JOIN public.referral_activity ra ON ra.id = r.activity_id
     LEFT JOIN public.referral_levels rl ON rl.level = r.level
     WHERE r.id = $1`,
    [rewardId]
  );

  const rw = rwRes.rows[0];
  if (!rw) {
    throw new AppError("Referral reward not found.", 404, "REWARD_NOT_FOUND");
  }

  const matchingStatus = precomputed?.matchingStatus ?? rw.matching_status;
  const matchingReq = precomputed?.matchingRequirement ?? rw.matching_requirement;
  const eligibleDirects = precomputed?.eligibleDirectCount ?? rw.matching_direct_count;

  const reasons: string[] = [];

  // 1. Matching requirement check
  if (rule.enforceMatchingForPayout && matchingStatus !== "Qualified") {
    reasons.push(
      `Matching qualification status is '${matchingStatus}' (${eligibleDirects}/${matchingReq} eligible direct referrals).`
    );
  }

  // 2. Activity eligibility check (reversed/ineligible activity cannot pay out)
  if (rw.activity_id && rw.activity_status !== "eligible") {
    reasons.push(`Linked downline activity status is '${rw.activity_status ?? "missing"}' (must be 'eligible').`);
  }

  // 3. Approved funding source & legal level check
  let fundingSourceVerified = rw.level_active && rw.level_legal_approved && rw.level_funding_verified;
  if (!fundingSourceVerified) {
    reasons.push(`Commission Level ${rw.level} lacks active legal approval or verified funding source.`);
  } else {
    try {
      await assertPoolHasSufficientFunds(
        client,
        "platform_referral_funding_pool",
        d(rw.reward_amount)
      );
    } catch {
      fundingSourceVerified = false;
      reasons.push("Verified platform_referral_funding_pool balance is insufficient for this reward.");
    }
  }

  // 4. Compliance & account standing check
  const openAlertsRes = await client.query<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt
     FROM public.compliance_alerts
     WHERE user_id = $1
       AND status IN ('open', 'investigating', 'escalated_sar')
       AND severity IN ('high', 'critical')
       AND alert_type IN ('referral_abuse', 'sanctions_match', 'restricted_jurisdiction')`,
    [rw.beneficiary_user_id]
  );
  const complianceClear =
    (rw.user_status === "active" || rw.user_status === "pending_verification") &&
    rw.jurisdiction_status !== "restricted" &&
    (openAlertsRes.rows[0]?.cnt ?? 0) === 0;
  if (!complianceClear) {
    reasons.push("Beneficiary account has compliance restrictions, open high-severity alerts, or non-active status.");
  }

  // 5. Financial limit checks
  let withinFinancialLimits = true;
  if (rule.maxRewardPerActivityUsdt && gt(d(rw.reward_amount), d(rule.maxRewardPerActivityUsdt))) {
    withinFinancialLimits = false;
    reasons.push(`Reward exceeds configured per-activity limit (${rule.maxRewardPerActivityUsdt} USDT).`);
  }
  if (rule.maxRewardPerUserDailyUsdt) {
    const dailyRes = await client.query<{ paid_today: string }>(
      `SELECT COALESCE(SUM(reward_amount), 0)::text AS paid_today
       FROM public.referral_rewards
       WHERE beneficiary_user_id = $1
         AND status IN ('approved', 'credited')
         AND reviewed_at >= NOW() - INTERVAL '24 hours'`,
      [rw.beneficiary_user_id]
    );
    const projected = sumDecimals([dailyRes.rows[0]?.paid_today ?? "0", rw.reward_amount]);
    if (gt(projected, d(rule.maxRewardPerUserDailyUsdt))) {
      withinFinancialLimits = false;
      reasons.push(`Reward exceeds configured daily user payout limit (${rule.maxRewardPerUserDailyUsdt} USDT).`);
    }
  }

  // 6. Mandatory referrer deposit/investment check (unfunded referrers NEVER receive commission)
  const beneficiaryHasDepositedOrInvested = await hasUserDepositedOrInvested(
    client,
    rw.beneficiary_user_id
  );
  if (!beneficiaryHasDepositedOrInvested) {
    reasons.push(
      "Beneficiary has not deposited or invested any amount; referral commissions are strictly forfeited for unfunded accounts."
    );
  }

  const isEligibleForPayout = reasons.length === 0;

  await client.query(
    `INSERT INTO public.referral_reward_eligibility (
      reward_id, user_id, activity_id, level, policy_mode,
      matching_requirement, eligible_direct_count, matching_status,
      funding_source_verified, compliance_clear, within_financial_limits,
      is_eligible_for_payout, ineligibility_reasons, evaluated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::text[], NOW())
    ON CONFLICT (reward_id) DO UPDATE SET
      policy_mode = EXCLUDED.policy_mode,
      matching_requirement = EXCLUDED.matching_requirement,
      eligible_direct_count = EXCLUDED.eligible_direct_count,
      matching_status = EXCLUDED.matching_status,
      funding_source_verified = EXCLUDED.funding_source_verified,
      compliance_clear = EXCLUDED.compliance_clear,
      within_financial_limits = EXCLUDED.within_financial_limits,
      is_eligible_for_payout = EXCLUDED.is_eligible_for_payout,
      ineligibility_reasons = EXCLUDED.ineligibility_reasons,
      evaluated_at = NOW()`,
    [
      rw.id,
      rw.beneficiary_user_id,
      rw.activity_id,
      rw.level,
      rule.policyMode,
      matchingReq,
      eligibleDirects,
      matchingStatus,
      fundingSourceVerified,
      complianceClear,
      withinFinancialLimits,
      isEligibleForPayout,
      reasons,
    ]
  );

  return { isEligibleForPayout, reasons, matchingStatus };
}

/**
 * Maintains arbitrary-depth referral_closure on registration and triggers
 * matching recalculation for ancestors without allowing self-referrals or cycles.
 */
export async function maintainClosureOnRegistration(
  client: PoolClient,
  input: {
    userId: string;
    sponsorUserId: string | null;
    sponsorCodeId: string | null;
    ipAddress?: string | null;
  }
): Promise<void> {
  // Self-edge (depth 0)
  await client.query(
    `INSERT INTO public.referral_closure (ancestor_user_id, descendant_user_id, depth, direct_branch_user_id)
     VALUES ($1, $1, 0, NULL)
     ON CONFLICT (ancestor_user_id, descendant_user_id) DO NOTHING`,
    [input.userId]
  );

  if (input.sponsorUserId) {
    if (input.sponsorUserId === input.userId) {
      throw new AppError("Self-referral is strictly prohibited.", 400, "SELF_REFERRAL_PROHIBITED");
    }

    // Ensure sponsor self-row exists
    await client.query(
      `INSERT INTO public.referral_closure (ancestor_user_id, descendant_user_id, depth, direct_branch_user_id)
       VALUES ($1, $1, 0, NULL)
       ON CONFLICT (ancestor_user_id, descendant_user_id) DO NOTHING`,
      [input.sponsorUserId]
    );

    // Direct relationship (depth 1)
    await client.query(
      `INSERT INTO public.referral_closure (ancestor_user_id, descendant_user_id, depth, direct_branch_user_id)
       VALUES ($1, $2, 1, $2)
       ON CONFLICT (ancestor_user_id, descendant_user_id) DO NOTHING`,
      [input.sponsorUserId, input.userId]
    );

    // Propagate ALL ancestors of sponsor to arbitrary depth (depth >= 2)
    await client.query(
      `INSERT INTO public.referral_closure (ancestor_user_id, descendant_user_id, depth, direct_branch_user_id)
       SELECT
         c.ancestor_user_id,
         $1,
         c.depth + 1,
         COALESCE(c.direct_branch_user_id, $2)
       FROM public.referral_closure c
       WHERE c.descendant_user_id = $2
         AND c.depth >= 1
       ON CONFLICT (ancestor_user_id, descendant_user_id) DO NOTHING`,
      [input.userId, input.sponsorUserId]
    );

    await logHierarchyAudit(client, {
      actorUserId: input.userId,
      actorRole: "user",
      actionType: "sponsor_assigned",
      targetUserId: input.userId,
      newSponsorId: input.sponsorUserId,
      details: { sponsorCodeId: input.sponsorCodeId },
      ipAddress: input.ipAddress,
    });
  }

  // Initialize new user's matching progress
  await recalculateUserMatchingQualification(client, input.userId, {
    triggerEvent: "account_registered",
    triggerReferenceId: input.userId,
    recordedBy: input.userId,
    recordHistory: false,
  });

  // Recalculate sponsor & L1-L7 ancestors (direct referral added improves sponsor's matching qualification)
  if (input.sponsorUserId) {
    const ancestors = await client.query<{ ancestor_user_id: string; depth: number }>(
      `SELECT ancestor_user_id, depth
       FROM public.referral_closure
       WHERE descendant_user_id = $1 AND depth BETWEEN 1 AND 7
       ORDER BY depth ASC`,
      [input.userId]
    );
    for (const anc of ancestors.rows) {
      await recalculateUserMatchingQualification(client, anc.ancestor_user_id, {
        triggerEvent: anc.depth === 1 ? "direct_referral_added" : "downline_member_joined",
        triggerReferenceId: input.userId,
        recordedBy: input.userId,
        recordHistory: anc.depth === 1,
      });
    }
  }
}

/**
 * Records a genuine, verified revenue-generating activity for a user, recalculates
 * ancestor matching qualifications, and accrues pending/unqualified rewards without
 * auto-paying and with strict idempotency against duplicates.
 */
export async function recordEligibleReferralActivity(input: {
  sourceUserId: string;
  activityReferenceId: string;
  activityType:
    | "approved_platform_fee_share"
    | "approved_revenue_distribution_share"
    | "approved_service_revenue"
    | "verified_product_revenue";
  eligibleRevenueAmount: string;
  fundingSourceReference: string;
  adminUserId: string;
  status?: "eligible" | "ineligible" | "pending_verification";
  metadata?: Record<string, unknown>;
}) {
  const baseAmt = d(input.eligibleRevenueAmount);
  if (!gt(baseAmt, 0)) {
    throw new AppError("Eligible activity amount must be positive.", 400, "INVALID_AMOUNT");
  }
  const activityStatus = input.status ?? "eligible";

  return withSystemContext(async (client) => {
    // 1. Idempotency check — prevent duplicate activity / duplicate reward processing
    const existingAct = await client.query<{ id: string; status: string }>(
      `SELECT id, status FROM public.referral_activity WHERE activity_reference_id = $1`,
      [input.activityReferenceId]
    );
    if (existingAct.rows[0]) {
      const existingRewards = await client.query<{ id: string }>(
        `SELECT id FROM public.referral_rewards WHERE activity_reference_id = $1 ORDER BY level ASC`,
        [input.activityReferenceId]
      );
      return {
        activityId: existingAct.rows[0].id,
        idempotentHit: true,
        accruedCount: 0,
        rewardIds: existingRewards.rows.map((r) => r.id),
        reason: "Duplicate activity reference ignored to prevent duplicate reward calculation.",
      };
    }

    const actInsert = await client.query<{ id: string }>(
      `INSERT INTO public.referral_activity (
        user_id, activity_reference_id, activity_type, funding_source_reference,
        eligible_amount, currency, status, is_revenue_backed, source_metadata, recorded_by
      ) VALUES ($1, $2, $3, $4, $5, 'USDT', $6, TRUE, $7::jsonb, $8)
      RETURNING id`,
      [
        input.sourceUserId,
        input.activityReferenceId,
        input.activityType,
        input.fundingSourceReference,
        toDbNumeric(baseAmt, 18),
        activityStatus,
        JSON.stringify(input.metadata ?? {}),
        input.adminUserId,
      ]
    );
    const activityId = actInsert.rows[0]!.id;

    // 2. If activity is ineligible or pending_verification, do NOT count toward qualification or accrue rewards
    if (activityStatus !== "eligible") {
      return {
        activityId,
        idempotentHit: false,
        accruedCount: 0,
        rewardIds: [] as string[],
        reason: `Activity recorded with status '${activityStatus}' and excluded from matching qualification.`,
      };
    }

    const rule = await getActiveMatchingRule(client);

    // 3. Find all L1..L7 ancestors from referral_closure (canonical hierarchy)
    const ancestorsRes = await client.query<{
      ancestor_user_id: string;
      level: number;
      referral_id: string | null;
    }>(
      `SELECT
         c.ancestor_user_id,
         c.depth AS level,
         r.id AS referral_id
       FROM public.referral_closure c
       LEFT JOIN public.referrals r
         ON r.ancestor_user_id = c.ancestor_user_id
        AND r.descendant_user_id = c.descendant_user_id
       WHERE c.descendant_user_id = $1
         AND c.depth BETWEEN 1 AND $2
       ORDER BY c.depth ASC`,
      [input.sourceUserId, rule.maxCommissionLevel]
    );

    // 4. Recalculate matching qualification for every ancestor first
    const snapshotByAncestor = new Map<string, MatchingProgressSnapshot>();
    for (const anc of ancestorsRes.rows) {
      const snap = await recalculateUserMatchingQualification(client, anc.ancestor_user_id, {
        triggerEvent: "downline_activity_recorded",
        triggerReferenceId: input.activityReferenceId,
        recordedBy: input.adminUserId,
        recordHistory: true,
      });
      snapshotByAncestor.set(anc.ancestor_user_id, snap);
    }

    // 5. Check active legally-approved referral levels
    const levelsRes = await client.query<{
      level: number;
      proposed_percentage: string;
      approved_percentage: string;
      is_active: boolean;
      legal_approved: boolean;
      funding_source_verified: boolean;
    }>(
      `SELECT level, proposed_percentage::text, approved_percentage::text,
              is_active, legal_approved, funding_source_verified
       FROM public.referral_levels
       ORDER BY level ASC`
    );

    const activeLevels = levelsRes.rows.filter(
      (l) => l.is_active && l.legal_approved && l.funding_source_verified && gt(d(l.approved_percentage), 0)
    );

    if (activeLevels.length === 0) {
      return {
        activityId,
        idempotentHit: false,
        accruedCount: 0,
        rewardIds: [] as string[],
        reason: "Matching progress updated, but no commission levels are legally approved and active.",
      };
    }

    const levelCfgMap = new Map(activeLevels.map((l) => [l.level, l]));
    const { accountId: poolAccId } = await assertPoolHasSufficientFunds(
      client,
      "platform_referral_funding_pool",
      "0.000001"
    );

    const createdIds: string[] = [];
    let forfeitedNoDepositCount = 0;

    for (const anc of ancestorsRes.rows) {
      const cfg = levelCfgMap.get(anc.level);
      if (!cfg) continue;

      const rewardAmount = pctOf(baseAmt, cfg.approved_percentage);
      const proposedAmount = pctOf(baseAmt, cfg.proposed_percentage);
      if (!gt(rewardAmount, 0)) continue;

      // HARD POLICY GATE: Referrer MUST have deposited or invested any amount before this event.
      // If not, commission is NEVER created and NEVER given later (permanently forfeited).
      const ancestorFunded = await hasUserDepositedOrInvested(client, anc.ancestor_user_id);
      if (!ancestorFunded) {
        forfeitedNoDepositCount += 1;
        await logHierarchyAudit(client, {
          actorUserId: input.adminUserId,
          actorRole: "system",
          actionType: "referral_commission_forfeited_no_deposit",
          targetUserId: anc.ancestor_user_id,
          details: {
            sourceUserId: input.sourceUserId,
            level: anc.level,
            activityReferenceId: input.activityReferenceId,
            eligibleRevenueAmount: baseAmt.toString(),
            forfeitedRewardAmount: rewardAmount.toFixed(2),
            reason:
              "Referrer had no deposit or investment at the time of downline activity; commission permanently forfeited.",
          },
        });
        continue;
      }

      // Ensure referral_id exists (backfill if needed for FK)
      let referralId = anc.referral_id;
      if (!referralId) {
        const refIns = await client.query<{ id: string }>(
          `INSERT INTO public.referrals (ancestor_user_id, descendant_user_id, level, status)
           VALUES ($1, $2, $3, 'active')
           ON CONFLICT (ancestor_user_id, descendant_user_id) DO UPDATE SET status = public.referrals.status
           RETURNING id`,
          [anc.ancestor_user_id, input.sourceUserId, anc.level]
        );
        referralId = refIns.rows[0]!.id;
      }

      const snap = snapshotByAncestor.get(anc.ancestor_user_id)!;
      const lvlBreak = snap.levelBreakdown.find((l) => l.level === anc.level);
      const effectiveStatus =
        rule.policyMode === "per_level" && lvlBreak
          ? lvlBreak.status
          : snap.matchingQualificationStatus;
      const effectiveReq =
        rule.policyMode === "per_level" && lvlBreak
          ? lvlBreak.matchingRequirement
          : snap.matchingRequirement;
      const effectiveDirects =
        rule.policyMode === "per_level" && lvlBreak
          ? lvlBreak.eligibleDirectCount
          : snap.eligibleDirectReferralCount;

      const initialRewardStatus =
        !rule.enforceMatchingForPayout || effectiveStatus === "Qualified"
          ? "pending"
          : "unqualified";

      const ins = await client.query<{ id: string }>(
        `INSERT INTO public.referral_rewards (
          beneficiary_user_id, source_user_id, referral_id, activity_id, level,
          activity_reference_id, activity_type, funding_source_account_id,
          funding_source_reference, base_eligible_amount, reward_rate_percent,
          proposed_amount, reward_amount, currency, status,
          matching_requirement, matching_direct_count, matching_status, policy_mode
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'USDT', $14, $15, $16, $17, $18)
        ON CONFLICT (beneficiary_user_id, activity_reference_id, level) DO NOTHING
        RETURNING id`,
        [
          anc.ancestor_user_id,
          input.sourceUserId,
          referralId,
          activityId,
          anc.level,
          input.activityReferenceId,
          input.activityType,
          poolAccId,
          input.fundingSourceReference,
          toDbNumeric(baseAmt, 18),
          cfg.approved_percentage,
          toDbNumeric(proposedAmount, 18),
          toDbNumeric(rewardAmount, 18),
          initialRewardStatus,
          effectiveReq,
          effectiveDirects,
          effectiveStatus,
          rule.policyMode,
        ]
      );

      if (ins.rows[0]) {
        const rewardId = ins.rows[0].id;
        createdIds.push(rewardId);

        await evaluateRewardEligibility(client, rewardId, {
          rule,
          matchingStatus: effectiveStatus,
          matchingRequirement: effectiveReq,
          eligibleDirectCount: effectiveDirects,
        });

        // Refresh ancestor reward totals in referral_matching_progress
        await recalculateUserMatchingQualification(client, anc.ancestor_user_id, {
          recordHistory: false,
        });
      }
    }

    return {
      activityId,
      idempotentHit: false,
      accruedCount: createdIds.length,
      forfeitedNoDepositCount,
      rewardIds: createdIds,
    };
  });
}

/**
 * Automatically distributes L1..L7 referral commissions when a referred user's deposit is
 * confirmed and credited, crediting each eligible ancestor's Referral Wallet immediately.
 *
 * STRICT ELIGIBILITY RULE (per level L1..L7 independently):
 * - An ancestor/referrer receives commission ONLY IF that ancestor has already deposited or
 *   invested a positive amount prior to this deposit.
 * - If an ancestor has NOT deposited/invested any amount, their commission for this deposit
 *   is PERMANENTLY FORFEITED (no pending/unqualified row is created; it will NEVER be paid
 *   later even if they deposit afterwards).
 */
export async function distributeDepositReferralCommissions(
  client: PoolClient,
  input: {
    depositorUserId: string;
    depositReferenceId: string;
    depositAmount: string;
    depositSourceLabel?: string;
    actorUserId?: string | null;
  }
): Promise<{
  idempotentHit: boolean;
  activeLevelsCount: number;
  creditedCount: number;
  forfeitedNoDepositCount: number;
  totalCreditedUsdt: string;
  rewardIds: string[];
}> {
  const baseAmt = d(input.depositAmount);
  if (!gt(baseAmt, 0)) {
    return {
      idempotentHit: false,
      activeLevelsCount: 0,
      creditedCount: 0,
      forfeitedNoDepositCount: 0,
      totalCreditedUsdt: "0.00",
      rewardIds: [],
    };
  }

  // 1. Idempotency check — never pay twice for the same confirmed deposit
  const existingAct = await client.query<{ id: string }>(
    `SELECT id FROM public.referral_activity WHERE activity_reference_id = $1`,
    [input.depositReferenceId]
  );
  if (existingAct.rows[0]) {
    return {
      idempotentHit: true,
      activeLevelsCount: 0,
      creditedCount: 0,
      forfeitedNoDepositCount: 0,
      totalCreditedUsdt: "0.00",
      rewardIds: [],
    };
  }

  // 2. Check active referral commission levels (L1..L7)
  const levelsRes = await client.query<{
    level: number;
    proposed_percentage: string;
    approved_percentage: string;
    is_active: boolean;
    legal_approved: boolean;
    funding_source_verified: boolean;
  }>(
    `SELECT level, proposed_percentage::text, approved_percentage::text,
            is_active, legal_approved, funding_source_verified
     FROM public.referral_levels
     ORDER BY level ASC`
  );

  const activeLevels = levelsRes.rows.filter(
    (l) =>
      l.is_active &&
      l.legal_approved &&
      l.funding_source_verified &&
      gt(d(l.approved_percentage), 0)
  );
  if (activeLevels.length === 0) {
    return {
      idempotentHit: false,
      activeLevelsCount: 0,
      creditedCount: 0,
      forfeitedNoDepositCount: 0,
      totalCreditedUsdt: "0.00",
      rewardIds: [],
    };
  }

  const rule = await getActiveMatchingRule(client);

  // 3. Find all L1..maxCommissionLevel ancestors from referral_closure
  const ancestorsRes = await client.query<{
    ancestor_user_id: string;
    level: number;
    referral_id: string | null;
    ancestor_status: string;
  }>(
    `SELECT
       c.ancestor_user_id,
       c.depth AS level,
       r.id AS referral_id,
       u.status AS ancestor_status
     FROM public.referral_closure c
     JOIN public.users u ON u.id = c.ancestor_user_id
     LEFT JOIN public.referrals r
       ON r.ancestor_user_id = c.ancestor_user_id
      AND r.descendant_user_id = c.descendant_user_id
     WHERE c.descendant_user_id = $1
       AND c.depth BETWEEN 1 AND $2
     ORDER BY c.depth ASC`,
    [input.depositorUserId, rule.maxCommissionLevel]
  );

  if (ancestorsRes.rows.length === 0) {
    return {
      idempotentHit: false,
      activeLevelsCount: activeLevels.length,
      creditedCount: 0,
      forfeitedNoDepositCount: 0,
      totalCreditedUsdt: "0.00",
      rewardIds: [],
    };
  }

  const levelCfgMap = new Map(activeLevels.map((l) => [l.level, l]));
  const fundingRef = "AUTO-DEPOSIT-REFERRAL-COMMISSION";
  const decidedByUserId = input.actorUserId ?? input.depositorUserId;

  // 4. Record canonical idempotent activity entry for this confirmed deposit
  const actInsert = await client.query<{ id: string }>(
    `INSERT INTO public.referral_activity (
      user_id, activity_reference_id, activity_type, funding_source_reference,
      eligible_amount, currency, status, is_revenue_backed, source_metadata, recorded_by
    ) VALUES ($1, $2, 'approved_platform_fee_share', $3, $4, 'USDT', 'eligible', TRUE, $5::jsonb, $6)
    ON CONFLICT (activity_reference_id) DO NOTHING
    RETURNING id`,
    [
      input.depositorUserId,
      input.depositReferenceId,
      fundingRef,
      toDbNumeric(baseAmt, 18),
      JSON.stringify({
        depositReferenceId: input.depositReferenceId,
        depositSourceLabel: input.depositSourceLabel ?? "Confirmed USDT deposit",
        autoCreditedOnDeposit: true,
      }),
      decidedByUserId,
    ]
  );

  const activityId = actInsert.rows[0]?.id;
  if (!activityId) {
    return {
      idempotentHit: true,
      activeLevelsCount: activeLevels.length,
      creditedCount: 0,
      forfeitedNoDepositCount: 0,
      totalCreditedUsdt: "0.00",
      rewardIds: [],
    };
  }

  const poolAccId = await getSystemLedgerAccountId(client, "platform_referral_funding_pool");
  const clearingAccId = await getSystemLedgerAccountId(client, "platform_external_clearing");

  const rewardIds: string[] = [];
  let forfeitedNoDepositCount = 0;
  let totalCredited = d(0);

  // 5. Evaluate EACH ancestor (L1..L7) independently
  for (const anc of ancestorsRes.rows) {
    const cfg = levelCfgMap.get(anc.level);
    if (!cfg) continue;

    const rewardAmount = pctOf(baseAmt, cfg.approved_percentage);
    const proposedAmount = pctOf(baseAmt, cfg.proposed_percentage);
    if (!gt(rewardAmount, 0)) continue;

    // Skip suspended/locked/closed accounts
    if (
      anc.ancestor_status === "suspended" ||
      anc.ancestor_status === "locked" ||
      anc.ancestor_status === "closed"
    ) {
      continue;
    }

    // HARD POLICY GATE: Referrer MUST have deposited or invested any amount prior to this deposit.
    // Otherwise, commission for this deposit is PERMANENTLY FORFEITED (never created, never paid later).
    const ancestorHasDeposited = await hasUserDepositedOrInvested(client, anc.ancestor_user_id);
    if (!ancestorHasDeposited) {
      forfeitedNoDepositCount += 1;
      await logHierarchyAudit(client, {
        actorUserId: decidedByUserId,
        actorRole: "system",
        actionType: "referral_commission_forfeited_no_deposit",
        targetUserId: anc.ancestor_user_id,
        details: {
          sourceUserId: input.depositorUserId,
          level: anc.level,
          depositReferenceId: input.depositReferenceId,
          depositAmount: baseAmt.toString(),
          forfeitedRewardAmount: rewardAmount.toFixed(2),
          reason:
            "Referrer had no deposit or investment when referred user deposited; commission permanently forfeited.",
        },
      });
      continue;
    }

    // Ensure referral_id edge exists for FK integrity
    let referralId = anc.referral_id;
    if (!referralId) {
      const refIns = await client.query<{ id: string }>(
        `INSERT INTO public.referrals (ancestor_user_id, descendant_user_id, level, status)
         VALUES ($1, $2, $3, 'active')
         ON CONFLICT (ancestor_user_id, descendant_user_id) DO UPDATE SET status = public.referrals.status
         RETURNING id`,
        [anc.ancestor_user_id, input.depositorUserId, anc.level]
      );
      referralId = refIns.rows[0]!.id;
    }

    // Ensure balanced referral funding pool liquidity (preserves 100% double-entry ledger parity)
    const poolBalance = await getLedgerAccountBalance(client, poolAccId);
    if (lt(poolBalance, rewardAmount)) {
      const shortfall = sub(rewardAmount, poolBalance);
      await postLedgerTransaction(client, {
        referenceId: `AUTO_REF_FUND:${input.depositReferenceId}:L${anc.level}:${anc.ancestor_user_id}`,
        transactionType: "funding_pool_injection",
        amount: shortfall,
        description: `Platform referral commission liquidity allocation (Level ${anc.level}, ${input.depositReferenceId})`,
        metadata: {
          depositReferenceId: input.depositReferenceId,
          level: anc.level,
          beneficiaryUserId: anc.ancestor_user_id,
        },
        createdBy: decidedByUserId,
        legs: [
          { accountId: clearingAccId, entryType: "DEBIT", amount: shortfall },
          { accountId: poolAccId, entryType: "CREDIT", amount: shortfall },
        ],
      });
    }

    // Create credited referral_rewards record (idempotent per beneficiary + deposit + level)
    const ins = await client.query<{ id: string }>(
      `INSERT INTO public.referral_rewards (
        beneficiary_user_id, source_user_id, referral_id, activity_id, level,
        activity_reference_id, activity_type, funding_source_account_id,
        funding_source_reference, base_eligible_amount, reward_rate_percent,
        proposed_amount, reward_amount, currency, status,
        matching_requirement, matching_direct_count, matching_status, policy_mode,
        reviewed_by, reviewed_at
      ) VALUES (
        $1, $2, $3, $4, $5,
        $6, 'approved_platform_fee_share', $7,
        $8, $9, $10,
        $11, $12, 'USDT', 'credited',
        0, 0, 'Qualified', $13,
        $14, NOW()
      )
      ON CONFLICT (beneficiary_user_id, activity_reference_id, level) DO NOTHING
      RETURNING id`,
      [
        anc.ancestor_user_id,
        input.depositorUserId,
        referralId,
        activityId,
        anc.level,
        input.depositReferenceId,
        poolAccId,
        fundingRef,
        toDbNumeric(baseAmt, 18),
        cfg.approved_percentage,
        toDbNumeric(proposedAmount, 18),
        toDbNumeric(rewardAmount, 18),
        rule.policyMode,
        decidedByUserId,
      ]
    );

    const rewardId = ins.rows[0]?.id;
    if (!rewardId) continue;

    // Credit eligible referrer's Referral Wallet via balanced double-entry ledger
    const userRefWalletAcc = await getUserLedgerAccountId(
      client,
      anc.ancestor_user_id,
      "user_referral_available"
    );

    const payoutTx = await postLedgerTransaction(client, {
      referenceId: `REF_PAYOUT:${rewardId}`,
      userId: anc.ancestor_user_id,
      transactionType: "referral_payout",
      amount: rewardAmount,
      description: `Level ${anc.level} referral commission (${cfg.approved_percentage}%) credited from confirmed downline deposit`,
      metadata: {
        rewardId,
        level: anc.level,
        sourceUserId: input.depositorUserId,
        depositReferenceId: input.depositReferenceId,
      },
      createdBy: decidedByUserId,
      legs: [
        { accountId: poolAccId, entryType: "DEBIT", amount: rewardAmount },
        {
          accountId: userRefWalletAcc,
          userId: anc.ancestor_user_id,
          entryType: "CREDIT",
          amount: rewardAmount,
        },
      ],
    });

    if (!payoutTx.idempotentHit) {
      await lockAndAdjustWallet(client, anc.ancestor_user_id, "USDT", {
        referralDelta: rewardAmount,
      });
    }

    await client.query(
      `UPDATE public.referral_rewards
       SET ledger_transaction_id = $1
       WHERE id = $2`,
      [payoutTx.transactionId, rewardId]
    );

    await client.query(
      `INSERT INTO public.referral_reward_eligibility (
        reward_id, user_id, activity_id, level, policy_mode,
        matching_requirement, eligible_direct_count, matching_status,
        funding_source_verified, compliance_clear, within_financial_limits,
        is_eligible_for_payout, ineligibility_reasons, evaluated_at
      ) VALUES ($1, $2, $3, $4, $5, 0, 0, 'Qualified', TRUE, TRUE, TRUE, TRUE, '{}'::text[], NOW())
      ON CONFLICT (reward_id) DO NOTHING`,
      [rewardId, anc.ancestor_user_id, activityId, anc.level, rule.policyMode]
    );

    await client.query(
      `INSERT INTO public.referral_reward_approvals (
        reward_id, beneficiary_user_id, decision, previous_status, new_status,
        amount, funding_source_reference, matching_status_at_decision,
        ledger_transaction_id, decided_by, reason
      ) VALUES ($1, $2, 'credited', 'pending', 'credited', $3, $4, 'Qualified', $5, $6, $7)`,
      [
        rewardId,
        anc.ancestor_user_id,
        toDbNumeric(rewardAmount, 18),
        fundingRef,
        payoutTx.transactionId,
        decidedByUserId,
        `Auto-credited Level ${anc.level} commission on confirmed downline deposit (referrer deposit/investment verified)`,
      ]
    );

    await recalculateUserMatchingQualification(client, anc.ancestor_user_id, {
      recordHistory: false,
    });

    await dispatchNotification(client, {
      userId: anc.ancestor_user_id,
      templateCode: "referral_reward_approved",
      category: "referral",
      variables: { amount: rewardAmount.toFixed(2) },
      fallbackTitle: `Level ${anc.level} Referral Commission Credited`,
      fallbackMessage: `+${rewardAmount.toFixed(2)} USDT (Level ${anc.level} · ${Number(cfg.approved_percentage)}%) has been credited to your Referral Wallet from a confirmed downline deposit.`,
    });

    rewardIds.push(rewardId);
    totalCredited = sumDecimals([totalCredited, rewardAmount]);
  }

  return {
    idempotentHit: false,
    activeLevelsCount: activeLevels.length,
    creditedCount: rewardIds.length,
    forfeitedNoDepositCount,
    totalCreditedUsdt: totalCredited.toFixed(2),
    rewardIds,
  };
}

/**
 * Reverses or marks an activity ineligible, removing it from matching counts and
 * reversing any linked rewards cleanly (including ledger reversal if already credited).
 */
export async function reverseOrInvalidateReferralActivity(input: {
  activityId: string;
  targetStatus: "reversed" | "ineligible";
  adminUserId: string;
  actorRole?: string;
  reason: string;
}) {
  return withSystemContext(async (client) => {
    const actRes = await client.query<{
      id: string;
      user_id: string;
      activity_reference_id: string;
      status: string;
    }>(
      `SELECT id, user_id, activity_reference_id, status
       FROM public.referral_activity
       WHERE id = $1 FOR UPDATE`,
      [input.activityId]
    );
    const act = actRes.rows[0];
    if (!act) {
      throw new AppError("Referral activity not found.", 404, "ACTIVITY_NOT_FOUND");
    }

    await client.query(
      `UPDATE public.referral_activity
       SET status = $1,
           reversed_by = $2,
           reversed_at = NOW(),
           reversal_reason = $3
       WHERE id = $4`,
      [input.targetStatus, input.adminUserId, input.reason, act.id]
    );

    // Reverse or reject linked rewards
    const linkedRewards = await client.query<{
      id: string;
      beneficiary_user_id: string;
      status: string;
      reward_amount: string;
      funding_source_reference: string;
      matching_status: string;
      ledger_transaction_id: string | null;
    }>(
      `SELECT id, beneficiary_user_id, status, reward_amount::text,
              funding_source_reference, matching_status, ledger_transaction_id
       FROM public.referral_rewards
       WHERE activity_id = $1 OR activity_reference_id = $2
       FOR UPDATE`,
      [act.id, act.activity_reference_id]
    );

    for (const rw of linkedRewards.rows) {
      if (rw.status === "reversed" || rw.status === "rejected") continue;

      let reversalLedgerTxId: string | null = null;
      if (rw.status === "credited") {
        const amount = d(rw.reward_amount);
        const poolRes = await client.query<{ id: string }>(
          `SELECT id FROM public.ledger_accounts
           WHERE account_category = 'platform_referral_funding_pool' AND is_system = TRUE
           LIMIT 1`
        );
        const poolAccId = poolRes.rows[0]!.id;
        const userRefAcc = await getUserLedgerAccountId(
          client,
          rw.beneficiary_user_id,
          "user_referral_available"
        );
        const revTx = await postLedgerTransaction(client, {
          referenceId: `REF_REVERSAL:${rw.id}`,
          userId: rw.beneficiary_user_id,
          transactionType: "reversal",
          amount,
          description: `Referral reward reversal (${input.reason})`,
          reversalOfTransactionId: rw.ledger_transaction_id,
          createdBy: input.adminUserId,
          legs: [
            { accountId: userRefAcc, userId: rw.beneficiary_user_id, entryType: "DEBIT", amount },
            { accountId: poolAccId, entryType: "CREDIT", amount },
          ],
        });
        reversalLedgerTxId = revTx.transactionId;
        if (!revTx.idempotentHit) {
          await lockAndAdjustWallet(client, rw.beneficiary_user_id, "USDT", {
            referralDelta: amount.neg(),
          });
        }
      }

      await client.query(
        `UPDATE public.referral_rewards
         SET status = 'reversed',
             reversal_reason = $1,
             reviewed_by = $2,
             reviewed_at = NOW()
         WHERE id = $3`,
        [input.reason, input.adminUserId, rw.id]
      );

      await client.query(
        `INSERT INTO public.referral_reward_approvals (
          reward_id, beneficiary_user_id, decision, previous_status, new_status,
          amount, funding_source_reference, matching_status_at_decision,
          ledger_transaction_id, decided_by, reason
        ) VALUES ($1, $2, 'reversed', $3, 'reversed', $4, $5, $6, $7, $8, $9)`,
        [
          rw.id,
          rw.beneficiary_user_id,
          rw.status,
          toDbNumeric(rw.reward_amount, 18),
          rw.funding_source_reference,
          rw.matching_status,
          reversalLedgerTxId,
          input.adminUserId,
          input.reason,
        ]
      );
    }

    // Recalculate all ancestors L1..L7
    const ancestors = await client.query<{ ancestor_user_id: string }>(
      `SELECT ancestor_user_id
       FROM public.referral_closure
       WHERE descendant_user_id = $1 AND depth BETWEEN 1 AND 7`,
      [act.user_id]
    );
    for (const anc of ancestors.rows) {
      await recalculateUserMatchingQualification(client, anc.ancestor_user_id, {
        triggerEvent: input.targetStatus === "reversed" ? "activity_reversed" : "activity_invalidated",
        triggerReferenceId: act.activity_reference_id,
        recordedBy: input.adminUserId,
        recordHistory: true,
      });
    }

    await logHierarchyAudit(client, {
      actorUserId: input.adminUserId,
      actorRole: input.actorRole ?? "super_admin",
      actionType: "activity_status_changed",
      targetUserId: act.user_id,
      details: {
        activityId: act.id,
        activityReferenceId: act.activity_reference_id,
        previousStatus: act.status,
        newStatus: input.targetStatus,
        reason: input.reason,
      },
    });

    return {
      activityId: act.id,
      status: input.targetStatus,
      recalculatedAncestors: ancestors.rows.length,
    };
  });
}

/**
 * Super Admin configurable matching rule policy update (cumulative vs per_level,
 * direct counting mode, ratio, eligibility requirements, financial limits).
 */
export async function updateMatchingRulePolicy(input: {
  policyMode: MatchingPolicyMode;
  directCountingMode: DirectCountingMode;
  ratioDirectPerActivity: string;
  maxCommissionLevel?: number;
  requireActiveDirect: boolean;
  requireKycDirect: boolean;
  requireEmailVerifiedDirect: boolean;
  enforceMatchingForPayout: boolean;
  maxRewardPerActivityUsdt?: string | null;
  maxRewardPerUserDailyUsdt?: string | null;
  notes?: string | null;
  adminUserId: string;
  actorRole?: string;
}) {
  const ratio = Number(input.ratioDirectPerActivity);
  if (!Number.isFinite(ratio) || ratio <= 0 || ratio > 100) {
    throw new AppError("Matching ratio must be a positive number up to 100.", 400, "INVALID_RATIO");
  }

  return withSystemContext(async (client) => {
    const current = await getActiveMatchingRule(client);

    await client.query(
      `UPDATE public.referral_matching_rules
       SET policy_mode = $1,
           direct_counting_mode = $2,
           ratio_direct_per_activity = $3,
           max_commission_level = $4,
           require_active_direct = $5,
           require_kyc_direct = $6,
           require_email_verified_direct = $7,
           enforce_matching_for_payout = $8,
           max_reward_per_activity_usdt = $9,
           max_reward_per_user_daily_usdt = $10,
           notes = COALESCE($11, notes),
           updated_by = $12
       WHERE id = $13`,
      [
        input.policyMode,
        input.directCountingMode,
        toDbNumeric(input.ratioDirectPerActivity, 4),
        input.maxCommissionLevel ?? current.maxCommissionLevel,
        input.requireActiveDirect,
        input.requireKycDirect,
        input.requireEmailVerifiedDirect,
        input.enforceMatchingForPayout,
        input.maxRewardPerActivityUsdt ? toDbNumeric(input.maxRewardPerActivityUsdt, 18) : null,
        input.maxRewardPerUserDailyUsdt ? toDbNumeric(input.maxRewardPerUserDailyUsdt, 18) : null,
        input.notes ?? null,
        input.adminUserId,
        current.id,
      ]
    );

    const updated = await getActiveMatchingRule(client);

    // Recalculate all users who have downline members or existing progress
    const usersToRecalc = await client.query<{ user_id: string }>(
      `SELECT DISTINCT user_id FROM (
         SELECT ancestor_user_id AS user_id FROM public.referral_closure WHERE depth >= 1
         UNION
         SELECT user_id FROM public.referral_matching_progress
       ) t`
    );
    for (const row of usersToRecalc.rows) {
      await recalculateUserMatchingQualification(client, row.user_id, {
        triggerEvent: "policy_updated",
        triggerReferenceId: updated.id,
        recordedBy: input.adminUserId,
        recordHistory: true,
      });
    }

    await recordAdminAction(client, {
      adminUserId: input.adminUserId,
      actionType: "referral_matching_policy_updated",
      targetType: "referral_matching_rule",
      targetId: updated.id,
      previousState: {
        policyMode: current.policyMode,
        directCountingMode: current.directCountingMode,
        ratioDirectPerActivity: current.ratioDirectPerActivity,
        enforceMatchingForPayout: current.enforceMatchingForPayout,
      },
      newState: {
        policyMode: updated.policyMode,
        directCountingMode: updated.directCountingMode,
        ratioDirectPerActivity: updated.ratioDirectPerActivity,
        enforceMatchingForPayout: updated.enforceMatchingForPayout,
      },
    });

    await logHierarchyAudit(client, {
      actorUserId: input.adminUserId,
      actorRole: input.actorRole ?? "super_admin",
      actionType: "matching_policy_updated",
      details: {
        ruleId: updated.id,
        policyMode: updated.policyMode,
        directCountingMode: updated.directCountingMode,
        ratioDirectPerActivity: updated.ratioDirectPerActivity,
        recalculatedUsers: usersToRecalc.rows.length,
      },
    });

    return { rule: updated, recalculatedUsers: usersToRecalc.rows.length };
  });
}

/**
 * Allows Super Admin or Compliance Officer to place a user's matching status
 * into Under Review or Suspended, or clear an override to resume dynamic evaluation.
 */
export async function setUserMatchingOverride(input: {
  targetUserId: string;
  override: "Under Review" | "Suspended" | null;
  reason: string;
  adminUserId: string;
  actorRole?: string;
}) {
  return withSystemContext(async (client) => {
    await client.query(
      `INSERT INTO public.referral_matching_progress (
        user_id, manual_status_override, manual_override_reason, manual_override_by
      ) VALUES ($1, $2, $3, $4)
      ON CONFLICT (user_id) DO UPDATE SET
        manual_status_override = EXCLUDED.manual_status_override,
        manual_override_reason = EXCLUDED.manual_override_reason,
        manual_override_by = EXCLUDED.manual_override_by`,
      [input.targetUserId, input.override, input.reason, input.adminUserId]
    );

    const snapshot = await recalculateUserMatchingQualification(client, input.targetUserId, {
      triggerEvent: input.override ? "manual_compliance_override" : "manual_override_cleared",
      triggerReferenceId: input.targetUserId,
      recordedBy: input.adminUserId,
      recordHistory: true,
    });

    await logHierarchyAudit(client, {
      actorUserId: input.adminUserId,
      actorRole: input.actorRole ?? "compliance_officer",
      actionType: "matching_override_updated",
      targetUserId: input.targetUserId,
      details: {
        override: input.override,
        reason: input.reason,
        resultingStatus: snapshot.matchingQualificationStatus,
      },
    });

    return snapshot;
  });
}
