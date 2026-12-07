import ExcelJS from "exceljs";
import type { PoolClient } from "pg";
import { withSystemContext } from "@/lib/db/pool";
import { d, sumDecimals } from "@/lib/math/decimal";
import { getEnv } from "@/lib/env";
import { recordAdminAction } from "@/lib/audit/logger";
import { AppError } from "@/lib/security/http";
import type { ReferralAdminCapabilities } from "@/lib/referrals/permissions";
import {
  getActiveMatchingRule,
  logHierarchyAudit,
  recalculateUserMatchingQualification,
  type MatchingQualificationStatus,
} from "@/lib/referrals/matching";

export interface HierarchyNodeRecord {
  userId: string;
  memberId: string;
  fullName: string;
  email: string;
  countryCode: string;
  referralCode: string | null;
  registeredAt: string;
  sponsorUserId: string | null;
  sponsorMemberId: string | null;
  sponsorName: string | null;
  networkDepth: number;
  directReferralCount: number;
  eligibleDirectReferralCount: number;
  totalDownlineCount: number;
  eligibleActivityCount: number;
  matchingRequirement: number;
  additionalReferralsRequired: number;
  matchingQualificationStatus: MatchingQualificationStatus;
  approvedRewardsTotal: string;
  pendingRewardsTotal: string;
  unqualifiedRewardsTotal: string;
  kycStatus: string;
  emailVerified: boolean;
  accountStatus: string;
  hasChildren: boolean;
  ancestorPath?: Array<{
    userId: string;
    memberId: string;
    fullName: string;
    depth: number;
  }>;
}

export interface HierarchyFilterParams {
  parentUserId?: string | null;
  search?: string;
  registeredFrom?: string;
  registeredTo?: string;
  accountStatus?: string;
  kycStatus?: string;
  commissionLevel?: number | "8+" | null;
  matchingStatus?: string;
  hasEligibleActivity?: "yes" | "no" | "";
  country?: string;
  page?: number;
  limit?: number;
}

interface RawNodeRow {
  user_id: string;
  member_id: string;
  full_name: string;
  email: string;
  country_code: string;
  referral_code: string | null;
  registered_at: string;
  sponsor_user_id: string | null;
  sponsor_member_id: string | null;
  sponsor_name: string | null;
  network_depth: number;
  direct_referral_count: number;
  eligible_direct_referral_count: number;
  total_downline_count: number;
  eligible_activity_count: number;
  matching_requirement: number;
  additional_referrals_required: number;
  matching_qualification_status: MatchingQualificationStatus;
  approved_rewards_total: string;
  pending_rewards_total: string;
  unqualified_rewards_total: string;
  kyc_status: string;
  email_verified: boolean;
  account_status: string;
}

function mapRawNode(row: RawNodeRow): HierarchyNodeRecord {
  return {
    userId: row.user_id,
    memberId: row.member_id,
    fullName: row.full_name,
    email: row.email,
    countryCode: row.country_code,
    referralCode: row.referral_code,
    registeredAt: row.registered_at,
    sponsorUserId: row.sponsor_user_id,
    sponsorMemberId: row.sponsor_member_id,
    sponsorName: row.sponsor_name,
    networkDepth: Number(row.network_depth ?? 0),
    directReferralCount: Number(row.direct_referral_count ?? 0),
    eligibleDirectReferralCount: Number(row.eligible_direct_referral_count ?? 0),
    totalDownlineCount: Number(row.total_downline_count ?? 0),
    eligibleActivityCount: Number(row.eligible_activity_count ?? 0),
    matchingRequirement: Number(row.matching_requirement ?? 0),
    additionalReferralsRequired: Number(row.additional_referrals_required ?? 0),
    matchingQualificationStatus: row.matching_qualification_status ?? "Not Qualified",
    approvedRewardsTotal: d(row.approved_rewards_total ?? "0").toFixed(2),
    pendingRewardsTotal: d(row.pending_rewards_total ?? "0").toFixed(2),
    unqualifiedRewardsTotal: d(row.unqualified_rewards_total ?? "0").toFixed(2),
    kycStatus: row.kyc_status ?? "unverified",
    emailVerified: Boolean(row.email_verified),
    accountStatus: row.account_status,
    hasChildren: Number(row.direct_referral_count ?? 0) > 0,
  };
}

function buildHierarchyWhereClause(filters: HierarchyFilterParams, startParamIdx = 1) {
  const conditions: string[] = [];
  const values: unknown[] = [];
  let idx = startParamIdx;

  const hasSearchOrFilters = Boolean(
    (filters.search && filters.search.trim().length > 0) ||
      filters.registeredFrom ||
      filters.registeredTo ||
      filters.accountStatus ||
      filters.kycStatus ||
      filters.commissionLevel ||
      filters.matchingStatus ||
      filters.hasEligibleActivity ||
      filters.country
  );

  if (filters.parentUserId) {
    conditions.push(`p.referred_by_user_id = $${idx++}`);
    values.push(filters.parentUserId);
  } else if (!hasSearchOrFilters) {
    // Root users mode (lazy tree entry point)
    conditions.push(`p.referred_by_user_id IS NULL`);
  }

  if (filters.search && filters.search.trim().length > 0) {
    const pattern = `%${filters.search.trim()}%`;
    conditions.push(`(
      u.id::text ILIKE $${idx}
      OR u.member_id ILIKE $${idx}
      OR p.full_name ILIKE $${idx}
      OR u.email ILIKE $${idx}
      OR COALESCE(rc.code, '') ILIKE $${idx}
      OR COALESCE(sp.member_id, '') ILIKE $${idx}
      OR COALESCE(sp.id::text, '') ILIKE $${idx}
      OR COALESCE(p.referred_by_code, '') ILIKE $${idx}
    )`);
    values.push(pattern);
    idx += 1;
  }

  if (filters.registeredFrom) {
    conditions.push(`u.created_at >= $${idx++}::timestamptz`);
    values.push(filters.registeredFrom);
  }
  if (filters.registeredTo) {
    conditions.push(`u.created_at <= ($${idx++}::timestamptz + INTERVAL '1 day')`);
    values.push(filters.registeredTo);
  }
  if (filters.accountStatus) {
    conditions.push(`u.status = $${idx++}`);
    values.push(filters.accountStatus);
  }
  if (filters.kycStatus) {
    conditions.push(`p.kyc_status = $${idx++}`);
    values.push(filters.kycStatus);
  }
  if (filters.country) {
    conditions.push(`UPPER(p.country_code) = UPPER($${idx++})`);
    values.push(filters.country.trim());
  }
  if (filters.matchingStatus) {
    conditions.push(
      `COALESCE(mp.matching_qualification_status, 'Not Qualified') = $${idx++}`
    );
    values.push(filters.matchingStatus);
  }
  if (filters.hasEligibleActivity === "yes") {
    conditions.push(`COALESCE(mp.eligible_downline_activity_count, 0) > 0`);
  } else if (filters.hasEligibleActivity === "no") {
    conditions.push(`COALESCE(mp.eligible_downline_activity_count, 0) = 0`);
  }
  if (filters.commissionLevel === "8+") {
    conditions.push(`COALESCE(depth_info.network_depth, 0) >= 8`);
  } else if (typeof filters.commissionLevel === "number" && filters.commissionLevel >= 1) {
    conditions.push(`COALESCE(depth_info.network_depth, 0) = $${idx++}`);
    values.push(filters.commissionLevel);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  return { whereSql, values, nextIdx: idx, hasSearchOrFilters };
}

const NODE_BASE_FROM_SQL = `
  FROM public.users u
  JOIN public.user_profiles p ON p.user_id = u.id
  LEFT JOIN public.users sp ON sp.id = p.referred_by_user_id
  LEFT JOIN public.user_profiles spp ON spp.user_id = p.referred_by_user_id
  LEFT JOIN public.referral_codes rc ON rc.user_id = u.id
  LEFT JOIN public.referral_matching_progress mp ON mp.user_id = u.id
  LEFT JOIN LATERAL (
    SELECT COALESCE(MAX(c.depth), 0)::int AS network_depth
    FROM public.referral_closure c
    WHERE c.descendant_user_id = u.id
  ) depth_info ON TRUE
  LEFT JOIN LATERAL (
    SELECT
      COUNT(*) FILTER (WHERE c.depth = 1)::int AS direct_cnt,
      COUNT(*) FILTER (WHERE c.depth >= 1)::int AS downline_cnt
    FROM public.referral_closure c
    WHERE c.ancestor_user_id = u.id
  ) tree_counts ON TRUE
  LEFT JOIN LATERAL (
    SELECT
      COALESCE(SUM(rw.reward_amount) FILTER (WHERE rw.status IN ('approved', 'credited')), 0)::text AS approved_total,
      COALESCE(SUM(rw.reward_amount) FILTER (WHERE rw.status = 'pending'), 0)::text AS pending_total,
      COALESCE(SUM(rw.reward_amount) FILTER (WHERE rw.status = 'unqualified'), 0)::text AS unqualified_total
    FROM public.referral_rewards rw
    WHERE rw.beneficiary_user_id = u.id
  ) rw_totals ON TRUE
`;

const NODE_SELECT_COLS = `
  u.id AS user_id,
  u.member_id,
  p.full_name,
  u.email,
  p.country_code,
  rc.code AS referral_code,
  u.created_at::text AS registered_at,
  p.referred_by_user_id AS sponsor_user_id,
  sp.member_id AS sponsor_member_id,
  spp.full_name AS sponsor_name,
  COALESCE(depth_info.network_depth, 0)::int AS network_depth,
  COALESCE(tree_counts.direct_cnt, 0)::int AS direct_referral_count,
  COALESCE(mp.eligible_direct_referral_count, 0)::int AS eligible_direct_referral_count,
  COALESCE(tree_counts.downline_cnt, 0)::int AS total_downline_count,
  COALESCE(mp.eligible_downline_activity_count, 0)::int AS eligible_activity_count,
  COALESCE(mp.matching_requirement, 0)::int AS matching_requirement,
  COALESCE(mp.additional_referrals_required, 0)::int AS additional_referrals_required,
  COALESCE(mp.matching_qualification_status, 'Not Qualified') AS matching_qualification_status,
  COALESCE(rw_totals.approved_total, '0') AS approved_rewards_total,
  COALESCE(rw_totals.pending_total, '0') AS pending_rewards_total,
  COALESCE(rw_totals.unqualified_total, '0') AS unqualified_rewards_total,
  p.kyc_status,
  u.email_verified,
  u.status AS account_status
`;

async function fetchAncestorPath(
  client: PoolClient,
  userId: string
): Promise<Array<{ userId: string; memberId: string; fullName: string; depth: number }>> {
  const res = await client.query<{
    user_id: string;
    member_id: string;
    full_name: string;
    depth: number;
  }>(
    `SELECT
       u.id AS user_id,
       u.member_id,
       p.full_name,
       c.depth
     FROM public.referral_closure c
     JOIN public.users u ON u.id = c.ancestor_user_id
     JOIN public.user_profiles p ON p.user_id = u.id
     WHERE c.descendant_user_id = $1
       AND c.depth > 0
     ORDER BY c.depth DESC`,
    [userId]
  );

  return res.rows.map((r) => ({
    userId: r.user_id,
    memberId: r.member_id,
    fullName: r.full_name,
    depth: r.depth,
  }));
}

export async function getAdminHierarchyNodes(
  filters: HierarchyFilterParams,
  actor: {
    userId: string;
    role: string;
    ipAddress?: string | null;
    skipAudit?: boolean;
  }
) {
  const page = Math.max(1, filters.page ?? 1);
  const limit = Math.min(100, Math.max(1, filters.limit ?? 25));
  const offset = (page - 1) * limit;

  return withSystemContext(async (client) => {
    const { whereSql, values, nextIdx, hasSearchOrFilters } = buildHierarchyWhereClause(filters, 1);

    const countRes = await client.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total ${NODE_BASE_FROM_SQL} ${whereSql}`,
      values
    );
    const total = countRes.rows[0]?.total ?? 0;

    const nodesRes = await client.query<RawNodeRow>(
      `SELECT ${NODE_SELECT_COLS}
       ${NODE_BASE_FROM_SQL}
       ${whereSql}
       ORDER BY u.created_at ASC
       LIMIT $${nextIdx} OFFSET $${nextIdx + 1}`,
      [...values, limit, offset]
    );

    const nodes: HierarchyNodeRecord[] = [];
    for (const row of nodesRes.rows) {
      const mapped = mapRawNode(row);
      // Include ancestor path when searching/filtering so admin sees network position
      if (hasSearchOrFilters && !filters.parentUserId) {
        mapped.ancestorPath = await fetchAncestorPath(client, mapped.userId);
      }
      nodes.push(mapped);
    }

    if (!actor.skipAudit) {
      await logHierarchyAudit(client, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        actionType: filters.parentUserId
          ? "hierarchy_children_expanded"
          : hasSearchOrFilters
          ? "hierarchy_searched"
          : "hierarchy_roots_viewed",
        targetUserId: filters.parentUserId ?? null,
        queryFilters: filters as Record<string, unknown>,
        details: { returnedCount: nodes.length, total, page, limit },
        ipAddress: actor.ipAddress,
      });
    }

    return {
      nodes,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        hasMore: offset + nodes.length < total,
      },
      mode: filters.parentUserId
        ? "children"
        : hasSearchOrFilters
        ? "search_results"
        : "roots",
    };
  });
}

export async function getAdminHierarchyAnalytics() {
  return withSystemContext(async (client) => {
    const overviewRes = await client.query<{
      total_root_users: number;
      total_network_members: number;
      total_direct_referrals: number;
      qualified_users: number;
      partially_qualified_users: number;
      unqualified_users: number;
      under_review_users: number;
      suspended_users: number;
      total_eligible_activities: number;
    }>(
      `SELECT
         COUNT(*) FILTER (WHERE p.referred_by_user_id IS NULL)::int AS total_root_users,
         COUNT(*)::int AS total_network_members,
         COUNT(*) FILTER (WHERE p.referred_by_user_id IS NOT NULL)::int AS total_direct_referrals,
         COUNT(*) FILTER (WHERE COALESCE(mp.matching_qualification_status, 'Not Qualified') = 'Qualified')::int AS qualified_users,
         COUNT(*) FILTER (WHERE COALESCE(mp.matching_qualification_status, 'Not Qualified') = 'Partially Qualified')::int AS partially_qualified_users,
         COUNT(*) FILTER (WHERE COALESCE(mp.matching_qualification_status, 'Not Qualified') = 'Not Qualified')::int AS unqualified_users,
         COUNT(*) FILTER (WHERE COALESCE(mp.matching_qualification_status, 'Not Qualified') = 'Under Review')::int AS under_review_users,
         COUNT(*) FILTER (WHERE u.status = 'suspended' OR COALESCE(mp.matching_qualification_status, 'Not Qualified') = 'Suspended')::int AS suspended_users,
         (SELECT COUNT(*)::int FROM public.referral_activity WHERE status = 'eligible' AND is_revenue_backed = TRUE) AS total_eligible_activities
       FROM public.users u
       JOIN public.user_profiles p ON p.user_id = u.id
       LEFT JOIN public.referral_matching_progress mp ON mp.user_id = u.id`
    );

    // Members at each global depth from root (Level 1 = direct referrals of roots, ..., Level 7, Level 8+)
    const depthCountsRes = await client.query<{
      depth_bucket: number;
      member_count: number;
    }>(
      `WITH user_depths AS (
         SELECT
           descendant_user_id AS user_id,
           MAX(depth) AS depth_from_root
         FROM public.referral_closure
         GROUP BY descendant_user_id
       )
       SELECT
         CASE WHEN depth_from_root >= 8 THEN 8 ELSE depth_from_root END AS depth_bucket,
         COUNT(*)::int AS member_count
       FROM user_depths
       WHERE depth_from_root >= 1
       GROUP BY 1
       ORDER BY 1 ASC`
    );

    // Eligible activity attributions by commission level (L1..L7)
    const activityByLevelRes = await client.query<{
      level: number;
      activity_count: number;
      total_eligible_volume: string;
    }>(
      `SELECT
         c.depth AS level,
         COUNT(*)::int AS activity_count,
         COALESCE(SUM(ra.eligible_amount), 0)::text AS total_eligible_volume
       FROM public.referral_activity ra
       JOIN public.referral_closure c
         ON c.descendant_user_id = ra.user_id
        AND c.depth BETWEEN 1 AND 7
       WHERE ra.status = 'eligible'
         AND ra.is_revenue_backed = TRUE
       GROUP BY c.depth
       ORDER BY c.depth ASC`
    );

    const depthMap = new Map(depthCountsRes.rows.map((r) => [r.depth_bucket, r.member_count]));
    const actMap = new Map(activityByLevelRes.rows.map((r) => [r.level, r]));

    const membersByLevel = [1, 2, 3, 4, 5, 6, 7, 8].map((lvl) => ({
      level: lvl,
      label: lvl === 8 ? "Level 8+" : `Level ${lvl}`,
      memberCount: depthMap.get(lvl) ?? 0,
      eligibleActivityCount: lvl <= 7 ? (actMap.get(lvl)?.activity_count ?? 0) : 0,
      eligibleActivityVolume: lvl <= 7 ? d(actMap.get(lvl)?.total_eligible_volume ?? "0").toFixed(2) : "0.00",
    }));

    const ov = overviewRes.rows[0]!;
    return {
      totalRootUsers: ov.total_root_users,
      totalNetworkMembers: ov.total_network_members,
      totalDirectReferrals: ov.total_direct_referrals,
      qualifiedUsers: ov.qualified_users,
      partiallyQualifiedUsers: ov.partially_qualified_users,
      unqualifiedUsers: ov.unqualified_users,
      underReviewUsers: ov.under_review_users,
      suspendedUsers: ov.suspended_users,
      totalEligibleActivities: ov.total_eligible_activities,
      membersByLevel,
    };
  });
}

export async function getAdminUserHierarchyDetail(params: {
  targetUserId: string;
  capabilities: ReferralAdminCapabilities;
  actor: { userId: string; role: string; ipAddress?: string | null };
}) {
  return withSystemContext(async (client) => {
    const profileRes = await client.query<{
      user_id: string;
      member_id: string;
      email: string;
      status: string;
      email_verified: boolean;
      created_at: string;
      full_name: string;
      phone_number: string | null;
      country_code: string;
      kyc_status: string;
      jurisdiction_status: string;
      referred_by_user_id: string | null;
      referred_by_code: string | null;
      referral_code: string | null;
      sponsor_member_id: string | null;
      sponsor_name: string | null;
      sponsor_email: string | null;
      sponsor_code: string | null;
    }>(
      `SELECT
         u.id AS user_id,
         u.member_id,
         u.email,
         u.status,
         u.email_verified,
         u.created_at::text,
         p.full_name,
         p.phone_number,
         p.country_code,
         p.kyc_status,
         p.jurisdiction_status,
         p.referred_by_user_id,
         p.referred_by_code,
         rc.code AS referral_code,
         sp.member_id AS sponsor_member_id,
         spp.full_name AS sponsor_name,
         sp.email AS sponsor_email,
         sprc.code AS sponsor_code
       FROM public.users u
       JOIN public.user_profiles p ON p.user_id = u.id
       LEFT JOIN public.referral_codes rc ON rc.user_id = u.id
       LEFT JOIN public.users sp ON sp.id = p.referred_by_user_id
       LEFT JOIN public.user_profiles spp ON spp.user_id = p.referred_by_user_id
       LEFT JOIN public.referral_codes sprc ON sprc.user_id = p.referred_by_user_id
       WHERE u.id = $1`,
      [params.targetUserId]
    );

    const profile = profileRes.rows[0];
    if (!profile) {
      throw new AppError("User not found in hierarchy.", 404, "USER_NOT_FOUND");
    }

    // Ensure matching snapshot is fresh
    const matchingProgress = await recalculateUserMatchingQualification(client, params.targetUserId, {
      recordHistory: false,
    });

    const ancestorPath = await fetchAncestorPath(client, params.targetUserId);

    // Direct referrals (depth = 1)
    const directRes = await client.query<RawNodeRow>(
      `SELECT ${NODE_SELECT_COLS}
       ${NODE_BASE_FROM_SQL}
       WHERE p.referred_by_user_id = $1
       ORDER BY u.created_at DESC
       LIMIT 100`,
      [params.targetUserId]
    );
    const directReferrals = directRes.rows.map(mapRawNode);

    // Level-wise downline breakdown (L1..L7 + L8+)
    const downlineLevelsRes = await client.query<{
      level_bucket: number;
      member_count: number;
      verified_count: number;
    }>(
      `SELECT
         CASE WHEN c.depth >= 8 THEN 8 ELSE c.depth END AS level_bucket,
         COUNT(*)::int AS member_count,
         COUNT(*) FILTER (WHERE p.kyc_status = 'verified')::int AS verified_count
       FROM public.referral_closure c
       JOIN public.user_profiles p ON p.user_id = c.descendant_user_id
       WHERE c.ancestor_user_id = $1 AND c.depth >= 1
       GROUP BY 1
       ORDER BY 1 ASC`,
      [params.targetUserId]
    );
    const levelMap = new Map(downlineLevelsRes.rows.map((r) => [r.level_bucket, r]));

    const levelRewardsRes = await client.query<{
      level: number;
      approved_total: string;
      pending_total: string;
    }>(
      `SELECT
         level,
         COALESCE(SUM(reward_amount) FILTER (WHERE status IN ('approved', 'credited')), 0)::text AS approved_total,
         COALESCE(SUM(reward_amount) FILTER (WHERE status = 'pending'), 0)::text AS pending_total
       FROM public.referral_rewards
       WHERE beneficiary_user_id = $1
       GROUP BY level`,
      [params.targetUserId]
    );
    const levelRewardMap = new Map(levelRewardsRes.rows.map((r) => [r.level, r]));

    const levelBreakdown = [1, 2, 3, 4, 5, 6, 7, 8].map((lvl) => {
      const m = levelMap.get(lvl);
      const mb = matchingProgress.levelBreakdown.find((b) => b.level === lvl);
      const rw = levelRewardMap.get(lvl);
      return {
        level: lvl,
        label: lvl === 8 ? "Level 8+" : `Level ${lvl}`,
        memberCount: m?.member_count ?? 0,
        verifiedCount: m?.verified_count ?? 0,
        eligibleActivityCount: mb?.eligibleActivityCount ?? 0,
        matchingRequirement: mb?.matchingRequirement ?? 0,
        matchingStatus: mb?.status ?? "Not Qualified",
        approvedRewardsTotal: params.capabilities.canViewCommissions
          ? d(rw?.approved_total ?? "0").toFixed(2)
          : null,
        pendingRewardsTotal: params.capabilities.canViewCommissions
          ? d(rw?.pending_total ?? "0").toFixed(2)
          : null,
      };
    });

    // Qualification history
    const qualHistoryRes = await client.query(
      `SELECT
         id, policy_mode, level, eligible_downline_activity_count,
         eligible_direct_referral_count, matching_requirement,
         additional_referrals_required, previous_status, qualification_status,
         trigger_event, trigger_reference_id, created_at::text
       FROM public.referral_qualifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [params.targetUserId]
    );

    // Reward history (permission-gated)
    let rewardHistory: Record<string, unknown>[] = [];
    if (params.capabilities.canViewCommissions) {
      const rwRes = await client.query(
        `SELECT
           r.id, r.level, r.activity_reference_id, r.activity_type,
           r.funding_source_reference, r.reward_rate_percent::text,
           r.proposed_amount::text, r.reward_amount::text, r.status,
           r.matching_requirement, r.matching_direct_count, r.matching_status,
           r.policy_mode, r.created_at::text, r.reviewed_at::text,
           u_src.member_id AS source_member_id, u_src.email AS source_email
         FROM public.referral_rewards r
         JOIN public.users u_src ON u_src.id = r.source_user_id
         WHERE r.beneficiary_user_id = $1
         ORDER BY r.created_at DESC
         LIMIT 50`,
        [params.targetUserId]
      );
      rewardHistory = rwRes.rows;
    }

    // Investment & transaction history (strictly gated by canViewFinancialDetails)
    let investmentHistory: Record<string, unknown>[] = [];
    let transactionHistory: Record<string, unknown>[] = [];
    let walletSummary: Record<string, string> | null = null;

    if (params.capabilities.canViewFinancialDetails) {
      const wRes = await client.query<{
        available_balance: string;
        invested_balance: string;
        roi_balance: string;
        referral_balance: string;
      }>(
        `SELECT available_balance::text, invested_balance::text,
                roi_balance::text, referral_balance::text
         FROM public.wallets WHERE user_id = $1 AND currency = 'USDT'`,
        [params.targetUserId]
      );
      if (wRes.rows[0]) {
        walletSummary = {
          availableBalance: d(wRes.rows[0].available_balance).toFixed(2),
          investedBalance: d(wRes.rows[0].invested_balance).toFixed(2),
          roiBalance: d(wRes.rows[0].roi_balance).toFixed(2),
          referralBalance: d(wRes.rows[0].referral_balance).toFixed(2),
        };
      }

      const invRes = await client.query(
        `SELECT
           ip.id, pr.name AS product_name, pr.code AS product_code,
           ip.principal_amount::text, ip.approved_rate_percent::text,
           ip.total_distributions_paid::text, ip.status,
           ip.started_at::text, ip.maturity_at::text
         FROM public.investment_positions ip
         JOIN public.investment_products pr ON pr.id = ip.product_id
         WHERE ip.user_id = $1
         ORDER BY ip.started_at DESC
         LIMIT 30`,
        [params.targetUserId]
      );
      investmentHistory = invRes.rows;

      const txRes = await client.query(
        `SELECT
           id, reference_id, transaction_type, amount::text, currency,
           status, description, created_at::text
         FROM public.ledger_transactions
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 40`,
        [params.targetUserId]
      );
      transactionHistory = txRes.rows;
    }

    // Audit history (gated by canViewAuditLogs)
    let auditHistory: Record<string, unknown>[] = [];
    if (params.capabilities.canViewAuditLogs) {
      const audRes = await client.query(
        `SELECT
           a.id, a.action_type, a.actor_role, a.details, a.created_at::text,
           au.email AS actor_email
         FROM public.referral_hierarchy_audit a
         LEFT JOIN public.users au ON au.id = a.actor_user_id
         WHERE a.target_user_id = $1
         ORDER BY a.created_at DESC
         LIMIT 40`,
        [params.targetUserId]
      );
      auditHistory = audRes.rows;
    }

    await logHierarchyAudit(client, {
      actorUserId: params.actor.userId,
      actorRole: params.actor.role,
      actionType: "hierarchy_user_inspected",
      targetUserId: params.targetUserId,
      details: {
        restrictedSupportView: params.capabilities.isRestrictedSupportView,
        viewedFinancials: params.capabilities.canViewFinancialDetails,
      },
      ipAddress: params.actor.ipAddress,
    });

    return {
      profile: {
        userId: profile.user_id,
        memberId: profile.member_id,
        fullName: profile.full_name,
        email: profile.email,
        phoneNumber: params.capabilities.isRestrictedSupportView ? null : profile.phone_number,
        countryCode: profile.country_code,
        referralCode: profile.referral_code,
        registeredAt: profile.created_at,
        kycStatus: profile.kyc_status,
        jurisdictionStatus: profile.jurisdiction_status,
        emailVerified: profile.email_verified,
        accountStatus: profile.status,
      },
      sponsor: profile.referred_by_user_id
        ? {
            userId: profile.referred_by_user_id,
            memberId: profile.sponsor_member_id,
            fullName: profile.sponsor_name,
            email: profile.sponsor_email,
            referralCode: profile.sponsor_code ?? profile.referred_by_code,
          }
        : null,
      ancestorPath,
      matchingProgress,
      walletSummary,
      directReferrals,
      levelBreakdown,
      qualificationHistory: qualHistoryRes.rows,
      rewardHistory,
      investmentHistory,
      transactionHistory,
      auditHistory,
      permissions: {
        canViewFinancialDetails: params.capabilities.canViewFinancialDetails,
        canViewCommissions: params.capabilities.canViewCommissions,
        canViewAuditLogs: params.capabilities.canViewAuditLogs,
        canManageEligibility: params.capabilities.canManageEligibility,
        canManageHierarchyStructure: params.capabilities.canManageHierarchyStructure,
        isRestrictedSupportView: params.capabilities.isRestrictedSupportView,
      },
    };
  });
}

export async function getAdminUserCompleteDownline(params: {
  targetUserId: string;
  page?: number;
  limit?: number;
  depth?: number | null;
  actor: { userId: string; role: string; ipAddress?: string | null };
}) {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(200, Math.max(1, params.limit ?? 50));
  const offset = (page - 1) * limit;

  return withSystemContext(async (client) => {
    const depthFilterSql = params.depth ? `AND c.depth = $2` : "";
    const countArgs = params.depth ? [params.targetUserId, params.depth] : [params.targetUserId];

    const totalRes = await client.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total
       FROM public.referral_closure c
       WHERE c.ancestor_user_id = $1 AND c.depth >= 1 ${depthFilterSql}`,
      countArgs
    );
    const total = totalRes.rows[0]?.total ?? 0;

    const listArgs = params.depth
      ? [params.targetUserId, params.depth, limit, offset]
      : [params.targetUserId, limit, offset];
    const limitIdx = params.depth ? 3 : 2;

    const rowsRes = await client.query<
      RawNodeRow & { relative_depth: number; direct_branch_user_id: string | null }
    >(
      `SELECT
         c.depth AS relative_depth,
         c.direct_branch_user_id,
         ${NODE_SELECT_COLS}
       FROM public.referral_closure c
       JOIN public.users u ON u.id = c.descendant_user_id
       JOIN public.user_profiles p ON p.user_id = u.id
       LEFT JOIN public.users sp ON sp.id = p.referred_by_user_id
       LEFT JOIN public.user_profiles spp ON spp.user_id = p.referred_by_user_id
       LEFT JOIN public.referral_codes rc ON rc.user_id = u.id
       LEFT JOIN public.referral_matching_progress mp ON mp.user_id = u.id
       LEFT JOIN LATERAL (
         SELECT COALESCE(MAX(c2.depth), 0)::int AS network_depth
         FROM public.referral_closure c2
         WHERE c2.descendant_user_id = u.id
       ) depth_info ON TRUE
       LEFT JOIN LATERAL (
         SELECT
           COUNT(*) FILTER (WHERE c3.depth = 1)::int AS direct_cnt,
           COUNT(*) FILTER (WHERE c3.depth >= 1)::int AS downline_cnt
         FROM public.referral_closure c3
         WHERE c3.ancestor_user_id = u.id
       ) tree_counts ON TRUE
       LEFT JOIN LATERAL (
         SELECT
           COALESCE(SUM(rw.reward_amount) FILTER (WHERE rw.status IN ('approved', 'credited')), 0)::text AS approved_total,
           COALESCE(SUM(rw.reward_amount) FILTER (WHERE rw.status = 'pending'), 0)::text AS pending_total,
           COALESCE(SUM(rw.reward_amount) FILTER (WHERE rw.status = 'unqualified'), 0)::text AS unqualified_total
         FROM public.referral_rewards rw
         WHERE rw.beneficiary_user_id = u.id
       ) rw_totals ON TRUE
       WHERE c.ancestor_user_id = $1 AND c.depth >= 1 ${depthFilterSql}
       ORDER BY c.depth ASC, u.created_at ASC
       LIMIT $${limitIdx} OFFSET $${limitIdx + 1}`,
      listArgs
    );

    await logHierarchyAudit(client, {
      actorUserId: params.actor.userId,
      actorRole: params.actor.role,
      actionType: "hierarchy_downline_viewed",
      targetUserId: params.targetUserId,
      details: { page, limit, depth: params.depth ?? null, returned: rowsRes.rows.length, total },
      ipAddress: params.actor.ipAddress,
    });

    return {
      rootUserId: params.targetUserId,
      members: rowsRes.rows.map((r) => ({
        ...mapRawNode(r),
        relativeDepth: r.relative_depth,
        directBranchUserId: r.direct_branch_user_id,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        hasMore: offset + rowsRes.rows.length < total,
      },
    };
  });
}

export async function getAdminCommissionManagement(
  filters: {
    userSearch?: string;
    level?: number | null;
    dateFrom?: string;
    dateTo?: string;
    rewardStatus?: string;
    qualificationStatus?: string;
    page?: number;
    limit?: number;
  },
  actor: { userId: string; role: string; ipAddress?: string | null }
) {
  const page = Math.max(1, filters.page ?? 1);
  const limit = Math.min(100, Math.max(1, filters.limit ?? 30));
  const offset = (page - 1) * limit;

  return withSystemContext(async (client) => {
    const matchingRule = await getActiveMatchingRule(client);

    const conditions: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    if (filters.userSearch && filters.userSearch.trim().length > 0) {
      const pat = `%${filters.userSearch.trim()}%`;
      conditions.push(`(
        u_ben.id::text ILIKE $${idx}
        OR u_ben.member_id ILIKE $${idx}
        OR u_ben.email ILIKE $${idx}
        OR p_ben.full_name ILIKE $${idx}
        OR u_src.member_id ILIKE $${idx}
        OR u_src.email ILIKE $${idx}
        OR r.activity_reference_id ILIKE $${idx}
      )`);
      values.push(pat);
      idx += 1;
    }
    if (filters.level && filters.level >= 1 && filters.level <= 7) {
      conditions.push(`r.level = $${idx++}`);
      values.push(filters.level);
    }
    if (filters.dateFrom) {
      conditions.push(`r.created_at >= $${idx++}::timestamptz`);
      values.push(filters.dateFrom);
    }
    if (filters.dateTo) {
      conditions.push(`r.created_at <= ($${idx++}::timestamptz + INTERVAL '1 day')`);
      values.push(filters.dateTo);
    }
    if (filters.rewardStatus) {
      conditions.push(`r.status = $${idx++}`);
      values.push(filters.rewardStatus);
    }
    if (filters.qualificationStatus) {
      conditions.push(`r.matching_status = $${idx++}`);
      values.push(filters.qualificationStatus);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const summaryRes = await client.query<{
      total_proposed: string;
      eligible_rewards: string;
      pending_rewards: string;
      approved_rewards: string;
      rejected_rewards: string;
      reversed_rewards: string;
      unqualified_rewards: string;
      suspended_rewards: string;
      total_records: number;
    }>(
      `SELECT
         COALESCE(SUM(CASE WHEN r.proposed_amount > 0 THEN r.proposed_amount ELSE r.reward_amount END), 0)::text AS total_proposed,
         COALESCE(SUM(r.reward_amount) FILTER (WHERE COALESCE(el.is_eligible_for_payout, FALSE) = TRUE AND r.status = 'pending'), 0)::text AS eligible_rewards,
         COALESCE(SUM(r.reward_amount) FILTER (WHERE r.status = 'pending'), 0)::text AS pending_rewards,
         COALESCE(SUM(r.reward_amount) FILTER (WHERE r.status IN ('approved', 'credited')), 0)::text AS approved_rewards,
         COALESCE(SUM(r.reward_amount) FILTER (WHERE r.status = 'rejected'), 0)::text AS rejected_rewards,
         COALESCE(SUM(r.reward_amount) FILTER (WHERE r.status = 'reversed'), 0)::text AS reversed_rewards,
         COALESCE(SUM(r.reward_amount) FILTER (WHERE r.status = 'unqualified'), 0)::text AS unqualified_rewards,
         COALESCE(SUM(r.reward_amount) FILTER (WHERE r.status = 'suspended'), 0)::text AS suspended_rewards,
         COUNT(*)::int AS total_records
       FROM public.referral_rewards r
       JOIN public.users u_ben ON u_ben.id = r.beneficiary_user_id
       JOIN public.user_profiles p_ben ON p_ben.user_id = r.beneficiary_user_id
       JOIN public.users u_src ON u_src.id = r.source_user_id
       LEFT JOIN public.referral_reward_eligibility el ON el.reward_id = r.id
       ${whereSql}`,
      values
    );

    const levelRowsRes = await client.query<{
      level: number;
      proposed_percentage: string;
      approved_percentage: string;
      is_active: boolean;
      reward_count: number;
      proposed_total: string;
      pending_total: string;
      approved_total: string;
      unqualified_total: string;
      rejected_total: string;
      reversed_total: string;
    }>(
      `SELECT
         rl.level,
         rl.proposed_percentage::text,
         rl.approved_percentage::text,
         rl.is_active,
         COUNT(r.id)::int AS reward_count,
         COALESCE(SUM(CASE WHEN r.proposed_amount > 0 THEN r.proposed_amount ELSE r.reward_amount END), 0)::text AS proposed_total,
         COALESCE(SUM(r.reward_amount) FILTER (WHERE r.status = 'pending'), 0)::text AS pending_total,
         COALESCE(SUM(r.reward_amount) FILTER (WHERE r.status IN ('approved', 'credited')), 0)::text AS approved_total,
         COALESCE(SUM(r.reward_amount) FILTER (WHERE r.status = 'unqualified'), 0)::text AS unqualified_total,
         COALESCE(SUM(r.reward_amount) FILTER (WHERE r.status = 'rejected'), 0)::text AS rejected_total,
         COALESCE(SUM(r.reward_amount) FILTER (WHERE r.status = 'reversed'), 0)::text AS reversed_total
       FROM public.referral_levels rl
       LEFT JOIN public.referral_rewards r ON r.level = rl.level
       GROUP BY rl.level, rl.proposed_percentage, rl.approved_percentage, rl.is_active
       ORDER BY rl.level ASC`
    );

    const rewardsRes = await client.query<{
      id: string;
      beneficiary_user_id: string;
      beneficiary_member_id: string;
      beneficiary_name: string;
      beneficiary_email: string;
      source_user_id: string;
      source_member_id: string;
      source_email: string;
      level: number;
      activity_id: string | null;
      activity_reference_id: string;
      activity_type: string;
      activity_status: string | null;
      matching_requirement: number;
      matching_direct_count: number;
      matching_status: MatchingQualificationStatus;
      policy_mode: string;
      funding_source_reference: string;
      base_eligible_amount: string;
      reward_rate_percent: string;
      proposed_amount: string;
      reward_amount: string;
      status: string;
      is_eligible_for_payout: boolean | null;
      ineligibility_reasons: string[] | null;
      rejection_reason: string | null;
      reversal_reason: string | null;
      created_at: string;
      reviewed_at: string | null;
    }>(
      `SELECT
         r.id,
         r.beneficiary_user_id,
         u_ben.member_id AS beneficiary_member_id,
         p_ben.full_name AS beneficiary_name,
         u_ben.email AS beneficiary_email,
         r.source_user_id,
         u_src.member_id AS source_member_id,
         u_src.email AS source_email,
         r.level,
         r.activity_id,
         r.activity_reference_id,
         r.activity_type,
         ra.status AS activity_status,
         r.matching_requirement,
         r.matching_direct_count,
         r.matching_status,
         r.policy_mode,
         r.funding_source_reference,
         r.base_eligible_amount::text,
         r.reward_rate_percent::text,
         r.proposed_amount::text,
         r.reward_amount::text,
         r.status,
         el.is_eligible_for_payout,
         el.ineligibility_reasons,
         r.rejection_reason,
         r.reversal_reason,
         r.created_at::text,
         r.reviewed_at::text
       FROM public.referral_rewards r
       JOIN public.users u_ben ON u_ben.id = r.beneficiary_user_id
       JOIN public.user_profiles p_ben ON p_ben.user_id = r.beneficiary_user_id
       JOIN public.users u_src ON u_src.id = r.source_user_id
       LEFT JOIN public.referral_activity ra ON ra.id = r.activity_id
       LEFT JOIN public.referral_reward_eligibility el ON el.reward_id = r.id
       ${whereSql}
       ORDER BY r.created_at DESC
       LIMIT $${idx} OFFSET $${idx + 1}`,
      [...values, limit, offset]
    );

    const recentApprovalsRes = await client.query(
      `SELECT
         a.id, a.reward_id, a.decision, a.previous_status, a.new_status,
         a.amount::text, a.funding_source_reference, a.matching_status_at_decision,
         a.reason, a.created_at::text,
         u_ben.member_id AS beneficiary_member_id,
         u_dec.email AS decided_by_email
       FROM public.referral_reward_approvals a
       JOIN public.users u_ben ON u_ben.id = a.beneficiary_user_id
       JOIN public.users u_dec ON u_dec.id = a.decided_by
       ORDER BY a.created_at DESC
       LIMIT 30`
    );

    const recentActivitiesRes = await client.query(
      `SELECT
         ra.id, ra.user_id, u.member_id, p.full_name, u.email,
         ra.activity_reference_id, ra.activity_type, ra.funding_source_reference,
         ra.eligible_amount::text, ra.status, ra.reversal_reason, ra.created_at::text
       FROM public.referral_activity ra
       JOIN public.users u ON u.id = ra.user_id
       JOIN public.user_profiles p ON p.user_id = ra.user_id
       ORDER BY ra.created_at DESC
       LIMIT 30`
    );

    await logHierarchyAudit(client, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      actionType: "commission_management_viewed",
      queryFilters: filters as Record<string, unknown>,
      details: { returnedRewards: rewardsRes.rows.length },
      ipAddress: actor.ipAddress,
    });

    const s = summaryRes.rows[0]!;
    return {
      matchingRule,
      summary: {
        totalProposedAmount: d(s.total_proposed).toFixed(2),
        eligibleRewardsAmount: d(s.eligible_rewards).toFixed(2),
        pendingRewardsAmount: d(s.pending_rewards).toFixed(2),
        approvedRewardsAmount: d(s.approved_rewards).toFixed(2),
        rejectedRewardsAmount: d(s.rejected_rewards).toFixed(2),
        reversedRewardsAmount: d(s.reversed_rewards).toFixed(2),
        unqualifiedRewardsAmount: d(s.unqualified_rewards).toFixed(2),
        suspendedRewardsAmount: d(s.suspended_rewards).toFixed(2),
        totalRecords: s.total_records,
      },
      levelBreakdown: levelRowsRes.rows.map((l) => ({
        level: l.level,
        proposedPercentage: l.proposed_percentage,
        approvedPercentage: l.approved_percentage,
        isActive: l.is_active,
        rewardCount: l.reward_count,
        proposedTotal: d(l.proposed_total).toFixed(2),
        pendingTotal: d(l.pending_total).toFixed(2),
        approvedTotal: d(l.approved_total).toFixed(2),
        unqualifiedTotal: d(l.unqualified_total).toFixed(2),
        rejectedTotal: d(l.rejected_total).toFixed(2),
        reversedTotal: d(l.reversed_total).toFixed(2),
      })),
      rewards: rewardsRes.rows.map((r) => ({
        id: r.id,
        userId: r.beneficiary_user_id,
        memberId: r.beneficiary_member_id,
        userName: r.beneficiary_name,
        userEmail: r.beneficiary_email,
        rewardSource: `${r.source_member_id} (${r.source_email}) · ${r.activity_type.replace(/_/g, " ")}`,
        sourceUserId: r.source_user_id,
        sourceMemberId: r.source_member_id,
        sourceEmail: r.source_email,
        commissionLevel: r.level,
        rewardRatePercent: r.reward_rate_percent,
        activityId: r.activity_id,
        eligibleActivityReference: r.activity_reference_id,
        activityType: r.activity_type,
        activityStatus: r.activity_status ?? "eligible",
        matchingRequirement: r.matching_requirement,
        matchingDirectCount: r.matching_direct_count,
        matchingStatus: r.matching_status,
        policyMode: r.policy_mode,
        fundingSource: r.funding_source_reference,
        baseEligibleAmount: d(r.base_eligible_amount).toFixed(2),
        proposedAmount: d(r.proposed_amount).toFixed(4),
        amount: d(r.reward_amount).toFixed(4),
        approvalStatus: r.status,
        isEligibleForPayout: Boolean(r.is_eligible_for_payout),
        ineligibilityReasons: r.ineligibility_reasons ?? [],
        rejectionReason: r.rejection_reason,
        reversalReason: r.reversal_reason,
        timestamp: r.created_at,
        reviewedAt: r.reviewed_at,
      })),
      recentApprovals: recentApprovalsRes.rows,
      recentActivities: recentActivitiesRes.rows,
      pagination: {
        page,
        limit,
        total: s.total_records,
        totalPages: Math.max(1, Math.ceil(s.total_records / limit)),
      },
    };
  });
}

export interface HierarchyExportRow {
  user_id: string;
  member_id: string;
  full_name: string;
  email: string;
  country_code: string;
  referral_code: string;
  registered_at: string;
  sponsor_user_id: string;
  sponsor_member_id: string;
  network_depth: number;
  direct_referral_count: number;
  eligible_direct_referral_count: number;
  total_downline_count: number;
  eligible_activity_count: number;
  matching_requirement: number;
  additional_referrals_required: number;
  matching_qualification_status: string;
  approved_rewards_usdt: string;
  pending_rewards_usdt: string;
  kyc_status: string;
  account_status: string;
}

function toCsvCell(val: unknown): string {
  const s = val === null || val === undefined ? "" : String(val);
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function exportAdminHierarchyReport(
  filters: HierarchyFilterParams,
  format: "csv" | "xlsx",
  actor: { userId: string; role: string; ipAddress?: string | null }
): Promise<{
  rows: HierarchyExportRow[];
  contentType: string;
  filename: string;
  buffer: Buffer;
}> {
  const rows = await withSystemContext(async (client) => {
    // Export ALL matching users (ignore parentUserId=null root default unless explicitly passed)
    const exportFilters: HierarchyFilterParams = { ...filters };
    const { whereSql, values } = buildHierarchyWhereClause(
      // If no filters and no parentUserId, export the entire platform hierarchy
      !exportFilters.parentUserId &&
        !exportFilters.search &&
        !exportFilters.registeredFrom &&
        !exportFilters.registeredTo &&
        !exportFilters.accountStatus &&
        !exportFilters.kycStatus &&
        !exportFilters.commissionLevel &&
        !exportFilters.matchingStatus &&
        !exportFilters.hasEligibleActivity &&
        !exportFilters.country
        ? { ...exportFilters, search: "%" }
        : exportFilters,
      1
    );

    const res = await client.query<RawNodeRow>(
      `SELECT ${NODE_SELECT_COLS}
       ${NODE_BASE_FROM_SQL}
       ${whereSql}
       ORDER BY COALESCE(depth_info.network_depth, 0) ASC, u.created_at ASC
       LIMIT 10000`,
      values
    );

    const mapped: HierarchyExportRow[] = res.rows.map((r) => {
      const n = mapRawNode(r);
      return {
        user_id: n.userId,
        member_id: n.memberId,
        full_name: n.fullName,
        email: n.email,
        country_code: n.countryCode,
        referral_code: n.referralCode ?? "",
        registered_at: n.registeredAt,
        sponsor_user_id: n.sponsorUserId ?? "",
        sponsor_member_id: n.sponsorMemberId ?? "ROOT",
        network_depth: n.networkDepth,
        direct_referral_count: n.directReferralCount,
        eligible_direct_referral_count: n.eligibleDirectReferralCount,
        total_downline_count: n.totalDownlineCount,
        eligible_activity_count: n.eligibleActivityCount,
        matching_requirement: n.matchingRequirement,
        additional_referrals_required: n.additionalReferralsRequired,
        matching_qualification_status: n.matchingQualificationStatus,
        approved_rewards_usdt: n.approvedRewardsTotal,
        pending_rewards_usdt: n.pendingRewardsTotal,
        kyc_status: n.kycStatus,
        account_status: n.accountStatus,
      };
    });

    await logHierarchyAudit(client, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      actionType: "hierarchy_exported",
      queryFilters: filters as Record<string, unknown>,
      details: { format, exportedRows: mapped.length },
      ipAddress: actor.ipAddress,
    });

    return mapped;
  });

  const headers: Array<keyof HierarchyExportRow> = [
    "user_id",
    "member_id",
    "full_name",
    "email",
    "country_code",
    "referral_code",
    "registered_at",
    "sponsor_user_id",
    "sponsor_member_id",
    "network_depth",
    "direct_referral_count",
    "eligible_direct_referral_count",
    "total_downline_count",
    "eligible_activity_count",
    "matching_requirement",
    "additional_referrals_required",
    "matching_qualification_status",
    "approved_rewards_usdt",
    "pending_rewards_usdt",
    "kyc_status",
    "account_status",
  ];

  if (format === "csv") {
    const lines = [
      headers.map(toCsvCell).join(","),
      ...rows.map((r) => headers.map((h) => toCsvCell(r[h])).join(",")),
    ];
    return {
      rows,
      contentType: "text/csv; charset=utf-8",
      filename: "royalty7-referral-hierarchy.csv",
      buffer: Buffer.from(lines.join("\n"), "utf8"),
    };
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Royalty 7 Referral Hierarchy Engine";
  const sheet = workbook.addWorksheet("REFERRAL_HIERARCHY");
  sheet.addRow(headers);
  for (const r of rows) {
    sheet.addRow(headers.map((h) => r[h]));
  }
  const arrayBuf = await workbook.xlsx.writeBuffer();
  return {
    rows,
    contentType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    filename: "royalty7-referral-hierarchy.xlsx",
    buffer: Buffer.from(arrayBuf),
  };
}

/**
 * Authorized Super Admin sponsor change with strict anti-cycle protection,
 * closure table rebuild for the moved subtree, and immutable audit logging.
 */
export async function changeUserSponsorAuthorized(input: {
  targetUserId: string;
  newSponsorUserId: string | null;
  reason: string;
  adminUserId: string;
  actorRole?: string;
  ipAddress?: string | null;
}) {
  if (input.newSponsorUserId && input.newSponsorUserId === input.targetUserId) {
    throw new AppError("Self-referral is strictly prohibited.", 400, "SELF_REFERRAL_PROHIBITED");
  }

  return withSystemContext(async (client) => {
    const curRes = await client.query<{ referred_by_user_id: string | null }>(
      `SELECT referred_by_user_id FROM public.user_profiles WHERE user_id = $1 FOR UPDATE`,
      [input.targetUserId]
    );
    if (!curRes.rows[0]) {
      throw new AppError("Target user not found.", 404, "USER_NOT_FOUND");
    }
    const previousSponsorId = curRes.rows[0].referred_by_user_id;

    if (input.newSponsorUserId) {
      // Check circular relationship: new sponsor cannot be in target's subtree
      const cycleCheck = await client.query(
        `SELECT 1 FROM public.referral_closure
         WHERE ancestor_user_id = $1 AND descendant_user_id = $2`,
        [input.targetUserId, input.newSponsorUserId]
      );
      if (cycleCheck.rowCount && cycleCheck.rowCount > 0) {
        throw new AppError(
          "Circular referral relationship detected: a user's downline member cannot become their sponsor.",
          400,
          "CIRCULAR_HIERARCHY_PROHIBITED"
        );
      }
    }

    // Collect old ancestors for recalculation
    const oldAncestorsRes = await client.query<{ ancestor_user_id: string }>(
      `SELECT ancestor_user_id FROM public.referral_closure
       WHERE descendant_user_id = $1 AND depth >= 1`,
      [input.targetUserId]
    );

    // Enable authorized transaction-local sponsor change guard
    await client.query(`SELECT set_config('app.allow_sponsor_change', 'true', true)`);

    let newSponsorCode: string | null = null;
    if (input.newSponsorUserId) {
      const codeRes = await client.query<{ code: string }>(
        `SELECT code FROM public.referral_codes WHERE user_id = $1`,
        [input.newSponsorUserId]
      );
      newSponsorCode = codeRes.rows[0]?.code ?? null;
    }

    await client.query(
      `UPDATE public.user_profiles
       SET referred_by_user_id = $1,
           referred_by_code = $2
       WHERE user_id = $3`,
      [input.newSponsorUserId, newSponsorCode, input.targetUserId]
    );

    // Remove old ancestor->subtree edges in referral_closure (keep internal subtree edges intact!)
    await client.query(
      `DELETE FROM public.referral_closure
       WHERE descendant_user_id IN (
         SELECT descendant_user_id FROM public.referral_closure WHERE ancestor_user_id = $1
       )
       AND ancestor_user_id NOT IN (
         SELECT descendant_user_id FROM public.referral_closure WHERE ancestor_user_id = $1
       )`,
      [input.targetUserId]
    );

    // Re-attach moved subtree under newSponsorUserId
    if (input.newSponsorUserId) {
      await client.query(
        `INSERT INTO public.referral_closure (ancestor_user_id, descendant_user_id, depth, direct_branch_user_id)
         SELECT
           sup.ancestor_user_id,
           sub.descendant_user_id,
           sup.depth + sub.depth + 1,
           CASE
             WHEN sup.depth = 0 THEN $1
             ELSE COALESCE(sup.direct_branch_user_id, $2)
           END
         FROM public.referral_closure sup
         CROSS JOIN public.referral_closure sub
         WHERE sup.descendant_user_id = $2
           AND sub.ancestor_user_id = $1
         ON CONFLICT (ancestor_user_id, descendant_user_id) DO NOTHING`,
        [input.targetUserId, input.newSponsorUserId]
      );
    }

    // Sync L1..L7 referrals table for moved subtree:
    // Suspend old edges that have historical referral_rewards FK references, and delete unreferenced old edges.
    await client.query(
      `UPDATE public.referrals r
       SET status = 'suspended'
       WHERE r.descendant_user_id IN (
         SELECT descendant_user_id FROM public.referral_closure WHERE ancestor_user_id = $1
       )
       AND r.ancestor_user_id NOT IN (
         SELECT descendant_user_id FROM public.referral_closure WHERE ancestor_user_id = $1
       )
       AND EXISTS (
         SELECT 1 FROM public.referral_rewards rr WHERE rr.referral_id = r.id
       )`,
      [input.targetUserId]
    );

    await client.query(
      `DELETE FROM public.referrals r
       WHERE r.descendant_user_id IN (
         SELECT descendant_user_id FROM public.referral_closure WHERE ancestor_user_id = $1
       )
       AND r.ancestor_user_id NOT IN (
         SELECT descendant_user_id FROM public.referral_closure WHERE ancestor_user_id = $1
       )
       AND NOT EXISTS (
         SELECT 1 FROM public.referral_rewards rr WHERE rr.referral_id = r.id
       )`,
      [input.targetUserId]
    );

    await client.query(
      `INSERT INTO public.referrals (ancestor_user_id, descendant_user_id, level, referral_code_id, status)
       SELECT c.ancestor_user_id, c.descendant_user_id, c.depth, rc.id, 'active'
       FROM public.referral_closure c
       JOIN public.referral_codes rc ON rc.user_id = c.ancestor_user_id
       WHERE c.descendant_user_id IN (
         SELECT descendant_user_id FROM public.referral_closure WHERE ancestor_user_id = $1
       )
       AND c.depth BETWEEN 1 AND 7
       ON CONFLICT (ancestor_user_id, descendant_user_id)
       DO UPDATE SET level = EXCLUDED.level, status = 'active'`,
      [input.targetUserId]
    );

    // Recalculate matching qualification for old + new ancestors
    const newAncestorsRes = await client.query<{ ancestor_user_id: string }>(
      `SELECT ancestor_user_id FROM public.referral_closure
       WHERE descendant_user_id = $1 AND depth BETWEEN 1 AND 7`,
      [input.targetUserId]
    );
    const affectedIds = new Set<string>([
      ...oldAncestorsRes.rows.map((r) => r.ancestor_user_id),
      ...newAncestorsRes.rows.map((r) => r.ancestor_user_id),
    ]);
    for (const uid of affectedIds) {
      await recalculateUserMatchingQualification(client, uid, {
        triggerEvent: "sponsor_changed",
        triggerReferenceId: input.targetUserId,
        recordedBy: input.adminUserId,
        recordHistory: true,
      });
    }

    await recordAdminAction(client, {
      adminUserId: input.adminUserId,
      actionType: "referral_sponsor_changed",
      targetType: "user",
      targetId: input.targetUserId,
      reason: input.reason,
      previousState: { sponsorUserId: previousSponsorId },
      newState: { sponsorUserId: input.newSponsorUserId },
      ipAddress: input.ipAddress,
    });

    await logHierarchyAudit(client, {
      actorUserId: input.adminUserId,
      actorRole: input.actorRole ?? "super_admin",
      actionType: "sponsor_changed",
      targetUserId: input.targetUserId,
      previousSponsorId,
      newSponsorId: input.newSponsorUserId,
      details: { reason: input.reason, recalculatedAncestors: affectedIds.size },
      ipAddress: input.ipAddress,
    });

    return {
      targetUserId: input.targetUserId,
      previousSponsorId,
      newSponsorUserId: input.newSponsorUserId,
      recalculatedAncestors: affectedIds.size,
    };
  });
}

// ============================================================================
// USER-SCOPED TEAM HIERARCHY (Strictly own downline subtree — zero contact PII)
// ============================================================================

export interface UserTeamHierarchyNode {
  userId: string;
  memberId: string;
  fullName: string;
  phoneNumber: string | null;
  countryCode: string;
  referralCode: string | null;
  registeredAt: string;
  sponsorUserId: string | null;
  sponsorMemberId: string | null;
  relativeLevel: number;
  directReferralCount: number;
  eligibleDirectReferralCount: number;
  totalDownlineCount: number;
  eligibleActivityCount: number;
  matchingRequirement: number;
  matchingQualificationStatus: MatchingQualificationStatus;
  accountStatus: string;
  hasChildren: boolean;
  pathFromYou?: Array<{
    userId: string;
    memberId: string;
    fullName: string;
    relativeLevel: number;
  }>;
}

export interface UserTeamHierarchyAnalytics {
  totalTeamMembers: number;
  directReferrals: number;
  activeMembers: number;
  qualifiedMembers: number;
  partiallyQualifiedMembers: number;
  totalEligibleActivities: number;
  deepestLevel: number;
  membersByLevel: Array<{
    level: number;
    label: string;
    memberCount: number;
    eligibleActivityCount: number;
  }>;
}

interface RawUserTeamNodeRow {
  user_id: string;
  member_id: string;
  full_name: string;
  phone_number: string | null;
  country_code: string;
  referral_code: string | null;
  registered_at: string;
  sponsor_user_id: string | null;
  sponsor_member_id: string | null;
  relative_level: number;
  direct_referral_count: number;
  eligible_direct_referral_count: number;
  total_downline_count: number;
  eligible_activity_count: number;
  matching_requirement: number;
  matching_qualification_status: MatchingQualificationStatus;
  account_status: string;
}

function mapUserTeamNode(row: RawUserTeamNodeRow): UserTeamHierarchyNode {
  return {
    userId: row.user_id,
    memberId: row.member_id,
    fullName: row.full_name,
    phoneNumber: row.phone_number ?? null,
    countryCode: row.country_code,
    referralCode: row.referral_code,
    registeredAt: row.registered_at,
    sponsorUserId: row.sponsor_user_id,
    sponsorMemberId: row.sponsor_member_id,
    relativeLevel: Number(row.relative_level ?? 0),
    directReferralCount: Number(row.direct_referral_count ?? 0),
    eligibleDirectReferralCount: Number(row.eligible_direct_referral_count ?? 0),
    totalDownlineCount: Number(row.total_downline_count ?? 0),
    eligibleActivityCount: Number(row.eligible_activity_count ?? 0),
    matchingRequirement: Number(row.matching_requirement ?? 0),
    matchingQualificationStatus: row.matching_qualification_status ?? "Not Qualified",
    accountStatus: row.account_status,
    hasChildren: Number(row.direct_referral_count ?? 0) > 0,
  };
}

const USER_TEAM_SELECT_COLS = `
  u.id AS user_id,
  u.member_id,
  p.full_name,
  p.phone_number,
  p.country_code,
  rc.code AS referral_code,
  u.created_at::text AS registered_at,
  p.referred_by_user_id AS sponsor_user_id,
  sp.member_id AS sponsor_member_id,
  c.depth::int AS relative_level,
  COALESCE(tree_counts.direct_cnt, 0)::int AS direct_referral_count,
  COALESCE(mp.eligible_direct_referral_count, 0)::int AS eligible_direct_referral_count,
  COALESCE(tree_counts.downline_cnt, 0)::int AS total_downline_count,
  COALESCE(mp.eligible_downline_activity_count, 0)::int AS eligible_activity_count,
  COALESCE(mp.matching_requirement, 0)::int AS matching_requirement,
  COALESCE(mp.matching_qualification_status, 'Not Qualified') AS matching_qualification_status,
  u.status AS account_status
`;

const USER_TEAM_JOINS = `
  JOIN public.users u ON u.id = c.descendant_user_id
  JOIN public.user_profiles p ON p.user_id = u.id
  LEFT JOIN public.users sp ON sp.id = p.referred_by_user_id
  LEFT JOIN public.referral_codes rc ON rc.user_id = u.id
  LEFT JOIN public.referral_matching_progress mp ON mp.user_id = u.id
  LEFT JOIN LATERAL (
    SELECT
      COUNT(*) FILTER (WHERE ch.depth = 1)::int AS direct_cnt,
      COUNT(*) FILTER (WHERE ch.depth >= 1)::int AS downline_cnt
    FROM public.referral_closure ch
    WHERE ch.ancestor_user_id = u.id
  ) tree_counts ON TRUE
`;

async function assertInUserSubtree(
  client: PoolClient,
  viewerUserId: string,
  targetUserId: string
): Promise<void> {
  if (viewerUserId === targetUserId) return;
  const checkRes = await client.query<{ depth: number }>(
    `SELECT depth FROM public.referral_closure
     WHERE ancestor_user_id = $1 AND descendant_user_id = $2 AND depth >= 1
     LIMIT 1`,
    [viewerUserId, targetUserId]
  );
  if (!checkRes.rows[0]) {
    throw new AppError(
      "You can only view members within your own downline hierarchy.",
      403,
      "FORBIDDEN_SUBTREE"
    );
  }
}

async function fetchRelativePathFromViewer(
  client: PoolClient,
  viewerUserId: string,
  targetUserId: string
): Promise<Array<{ userId: string; memberId: string; fullName: string; relativeLevel: number }>> {
  const res = await client.query<{
    user_id: string;
    member_id: string;
    full_name: string;
    relative_level: number;
  }>(
    `SELECT
       u.id AS user_id,
       u.member_id,
       p.full_name,
       c_from_viewer.depth::int AS relative_level
     FROM public.referral_closure c_to_target
     JOIN public.referral_closure c_from_viewer
       ON c_from_viewer.ancestor_user_id = $1
      AND c_from_viewer.descendant_user_id = c_to_target.ancestor_user_id
     JOIN public.users u ON u.id = c_to_target.ancestor_user_id
     JOIN public.user_profiles p ON p.user_id = u.id
     WHERE c_to_target.descendant_user_id = $2
       AND c_to_target.depth > 0
     ORDER BY c_from_viewer.depth ASC`,
    [viewerUserId, targetUserId]
  );
  return res.rows.map((r) => ({
    userId: r.user_id,
    memberId: r.member_id,
    fullName: r.full_name,
    relativeLevel: Number(r.relative_level),
  }));
}

export async function getUserTeamHierarchy(params: {
  viewerUserId: string;
  parentUserId?: string | null;
  search?: string;
  level?: number | "8+" | null;
  matchingStatus?: string;
  accountStatus?: string;
  page?: number;
  limit?: number;
  includeAnalytics?: boolean;
}) {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(100, Math.max(1, params.limit ?? 25));
  const offset = (page - 1) * limit;
  const env = getEnv();

  return withSystemContext(async (client) => {
    // 1. Validate parentUserId is strictly inside the viewer's own downline (or self)
    const targetParentId = params.parentUserId?.trim() || params.viewerUserId;
    await assertInUserSubtree(client, params.viewerUserId, targetParentId);

    // 2. Fetch the viewer's own root node (relativeLevel = 0)
    const rootRes = await client.query<RawUserTeamNodeRow>(
      `SELECT ${USER_TEAM_SELECT_COLS}
       FROM public.referral_closure c
       ${USER_TEAM_JOINS}
       WHERE c.ancestor_user_id = $1 AND c.descendant_user_id = $1 AND c.depth = 0
       LIMIT 1`,
      [params.viewerUserId]
    );
    const rootNode = rootRes.rows[0] ? mapUserTeamNode(rootRes.rows[0]) : null;
    const referralCode = rootNode?.referralCode ?? "";
    const referralUrl = referralCode ? `${env.NEXT_PUBLIC_APP_URL}/register?ref=${referralCode}` : "";

    // 3. Determine whether we are in search/filter mode across full downline or lazy child mode
    const hasFilters = Boolean(
      (params.search && params.search.trim().length > 0) ||
        params.level ||
        params.matchingStatus ||
        params.accountStatus
    );

    const conditions: string[] = [`c.ancestor_user_id = $1`, `c.depth >= 1`];
    const values: unknown[] = [params.viewerUserId];
    let idx = 2;

    if (params.parentUserId?.trim()) {
      conditions.push(`p.referred_by_user_id = $${idx++}`);
      values.push(targetParentId);
    } else if (!hasFilters) {
      // Default tree view: Level 1 directs of the viewer
      conditions.push(`p.referred_by_user_id = $${idx++}`);
      values.push(params.viewerUserId);
    }

    if (params.search && params.search.trim().length > 0) {
      const pattern = `%${params.search.trim()}%`;
      conditions.push(`(
        u.member_id ILIKE $${idx}
        OR p.full_name ILIKE $${idx}
        OR COALESCE(p.phone_number, '') ILIKE $${idx}
        OR COALESCE(rc.code, '') ILIKE $${idx}
        OR COALESCE(sp.member_id, '') ILIKE $${idx}
      )`);
      values.push(pattern);
      idx += 1;
    }

    if (params.level === "8+") {
      conditions.push(`c.depth >= 8`);
    } else if (typeof params.level === "number" && params.level >= 1) {
      conditions.push(`c.depth = $${idx++}`);
      values.push(params.level);
    }

    if (params.matchingStatus) {
      conditions.push(
        `COALESCE(mp.matching_qualification_status, 'Not Qualified') = $${idx++}`
      );
      values.push(params.matchingStatus);
    }

    if (params.accountStatus) {
      conditions.push(`u.status = $${idx++}`);
      values.push(params.accountStatus);
    }

    const whereSql = `WHERE ${conditions.join(" AND ")}`;

    const countRes = await client.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM public.referral_closure c
       ${USER_TEAM_JOINS}
       ${whereSql}`,
      values
    );
    const total = Number(countRes.rows[0]?.cnt ?? 0);

    const listValues = [...values, limit, offset];
    const rowsRes = await client.query<RawUserTeamNodeRow>(
      `SELECT ${USER_TEAM_SELECT_COLS}
       FROM public.referral_closure c
       ${USER_TEAM_JOINS}
       ${whereSql}
       ORDER BY c.depth ASC, u.created_at DESC
       LIMIT $${idx} OFFSET $${idx + 1}`,
      listValues
    );

    const nodes = rowsRes.rows.map(mapUserTeamNode);

    if (hasFilters && !params.parentUserId) {
      for (const n of nodes) {
        n.pathFromYou = await fetchRelativePathFromViewer(client, params.viewerUserId, n.userId);
      }
    }

    let analytics: UserTeamHierarchyAnalytics | undefined;
    if (params.includeAnalytics) {
      const ovRes = await client.query<{
        total_team_members: number;
        direct_referrals: number;
        active_members: number;
        qualified_members: number;
        partially_qualified_members: number;
        deepest_level: number;
      }>(
        `SELECT
           COUNT(*)::int AS total_team_members,
           COUNT(*) FILTER (WHERE c.depth = 1)::int AS direct_referrals,
           COUNT(*) FILTER (WHERE u.status = 'active')::int AS active_members,
           COUNT(*) FILTER (WHERE COALESCE(mp.matching_qualification_status, 'Not Qualified') = 'Qualified')::int AS qualified_members,
           COUNT(*) FILTER (WHERE COALESCE(mp.matching_qualification_status, 'Not Qualified') = 'Partially Qualified')::int AS partially_qualified_members,
           COALESCE(MAX(c.depth), 0)::int AS deepest_level
         FROM public.referral_closure c
         JOIN public.users u ON u.id = c.descendant_user_id
         LEFT JOIN public.referral_matching_progress mp ON mp.user_id = u.id
         WHERE c.ancestor_user_id = $1 AND c.depth >= 1`,
        [params.viewerUserId]
      );

      const levelCountsRes = await client.query<{
        level_bucket: number;
        member_count: number;
      }>(
        `SELECT
           CASE WHEN c.depth >= 8 THEN 8 ELSE c.depth END AS level_bucket,
           COUNT(*)::int AS member_count
         FROM public.referral_closure c
         WHERE c.ancestor_user_id = $1 AND c.depth >= 1
         GROUP BY 1
         ORDER BY 1 ASC`,
        [params.viewerUserId]
      );

      const actRes = await client.query<{
        level_bucket: number;
        activity_count: number;
      }>(
        `SELECT
           CASE WHEN c.depth >= 8 THEN 8 ELSE c.depth END AS level_bucket,
           COUNT(*)::int AS activity_count
         FROM public.referral_closure c
         JOIN public.referral_activity ra
           ON ra.user_id = c.descendant_user_id
          AND ra.status = 'eligible'
          AND ra.is_revenue_backed = TRUE
         WHERE c.ancestor_user_id = $1 AND c.depth >= 1
         GROUP BY 1`,
        [params.viewerUserId]
      );

      const lvlMap = new Map(levelCountsRes.rows.map((r) => [r.level_bucket, r.member_count]));
      const actMap = new Map(actRes.rows.map((r) => [r.level_bucket, r.activity_count]));
      const totalEligibleActivities = actRes.rows.reduce((acc, r) => acc + r.activity_count, 0);

      const membersByLevel = [1, 2, 3, 4, 5, 6, 7, 8].map((lvl) => ({
        level: lvl,
        label: lvl === 8 ? "Level 8+" : `Level ${lvl}`,
        memberCount: lvlMap.get(lvl) ?? 0,
        eligibleActivityCount: actMap.get(lvl) ?? 0,
      }));

      const ov = ovRes.rows[0]!;
      analytics = {
        totalTeamMembers: ov.total_team_members,
        directReferrals: ov.direct_referrals,
        activeMembers: ov.active_members,
        qualifiedMembers: ov.qualified_members,
        partiallyQualifiedMembers: ov.partially_qualified_members,
        totalEligibleActivities,
        deepestLevel: ov.deepest_level,
        membersByLevel,
      };
    }

    return {
      mode: params.parentUserId
        ? "children"
        : hasFilters
        ? "search_results"
        : "tree",
      rootNode,
      referralCode,
      referralUrl,
      nodes,
      analytics,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        hasMore: offset + nodes.length < total,
      },
    };
  });
}

export async function getUserTeamDownline(params: {
  viewerUserId: string;
  targetUserId?: string | null;
  depth?: number | "all";
  page?: number;
  limit?: number;
}) {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(100, Math.max(1, params.limit ?? 50));
  const offset = (page - 1) * limit;

  return withSystemContext(async (client) => {
    const rootId = params.targetUserId?.trim() || params.viewerUserId;
    await assertInUserSubtree(client, params.viewerUserId, rootId);

    const depthFilter =
      typeof params.depth === "number" && params.depth >= 1 ? params.depth : null;

    const countRes = await client.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM public.referral_closure c
       WHERE c.ancestor_user_id = $1
         AND c.depth >= 1
         AND ($2::int IS NULL OR c.depth = $2)`,
      [rootId, depthFilter]
    );
    const total = Number(countRes.rows[0]?.cnt ?? 0);

    const rowsRes = await client.query<RawUserTeamNodeRow>(
      `SELECT ${USER_TEAM_SELECT_COLS}
       FROM public.referral_closure c
       ${USER_TEAM_JOINS}
       WHERE c.ancestor_user_id = $1
         AND c.depth >= 1
         AND ($2::int IS NULL OR c.depth = $2)
       ORDER BY c.depth ASC, u.created_at DESC
       LIMIT $3 OFFSET $4`,
      [rootId, depthFilter, limit, offset]
    );

    const members = rowsRes.rows.map(mapUserTeamNode);

    return {
      rootUserId: rootId,
      members,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        hasMore: offset + members.length < total,
      },
    };
  });
}

// Re-export helper so callers can sum decimals consistently if needed
export { sumDecimals };
