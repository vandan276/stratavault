import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { withSystemContext } from "@/lib/db/pool";
import {
  approveAndCreditReferralReward,
  configureReferralLevelGovernance,
} from "@/lib/referrals/service";
import {
  getActiveMatchingRule,
  updateMatchingRulePolicy,
} from "@/lib/referrals/matching";
import {
  assertHierarchyAccess,
  getReferralAdminCapabilities,
} from "@/lib/referrals/permissions";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

export async function GET() {
  try {
    const session = await requirePermission("referrals.read");
    const capabilities = getReferralAdminCapabilities(session);

    const data = await withSystemContext(async (client) => {
      const levels = await client.query(
        `SELECT level, proposed_percentage::text, approved_percentage::text,
                is_active, eligibility_rule, legal_approved, legal_approval_ref,
                funding_source_verified, funding_source_description
         FROM public.referral_levels
         ORDER BY level ASC`
      );

      const matchingRule = await getActiveMatchingRule(client);

      const rewards = capabilities.canViewCommissions
        ? (
            await client.query(
              `SELECT r.id, u_ben.email AS beneficiary_email, u_ben.member_id AS beneficiary_member_id,
                      u_src.email AS source_email, u_src.member_id AS source_member_id,
                      r.level, r.activity_type, r.activity_reference_id,
                      r.funding_source_reference,
                      r.base_eligible_amount::text, r.reward_rate_percent::text,
                      r.proposed_amount::text, r.reward_amount::text,
                      r.matching_requirement, r.matching_direct_count, r.matching_status,
                      r.policy_mode, r.status, r.created_at::text
               FROM public.referral_rewards r
               JOIN public.users u_ben ON u_ben.id = r.beneficiary_user_id
               JOIN public.users u_src ON u_src.id = r.source_user_id
               ORDER BY r.created_at DESC
               LIMIT 100`
            )
          ).rows
        : [];

      const relationships = await client.query(
        `SELECT
           COUNT(*) FILTER (WHERE depth >= 1)::text AS total_links,
           COUNT(*) FILTER (WHERE depth = 1)::text AS direct_links
         FROM public.referral_closure`
      );

      return {
        levels: levels.rows,
        matchingRule,
        rewards,
        stats: relationships.rows[0],
        capabilities,
      };
    });

    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

const refActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("configure_level"),
    level: z.number().int().min(1).max(7),
    approvedPercentage: z.string().regex(/^\d+(\.\d+)?$/),
    isActive: z.boolean(),
    legalApprovalRef: z.string().optional(),
    fundingSourceDescription: z.string().optional(),
  }),
  z.object({
    action: z.literal("review_reward"),
    rewardId: z.string().uuid(),
    decision: z.enum(["approve_and_credit", "reject", "reverse", "suspend"]),
    reason: z.string().optional(),
  }),
  z.object({
    action: z.literal("update_matching_rule"),
    policyMode: z.enum(["cumulative", "per_level"]),
    directCountingMode: z.enum(["exclude_source_branches", "all_eligible_directs"]),
    ratioDirectPerActivity: z.string().regex(/^\d+(\.\d+)?$/),
    maxCommissionLevel: z.number().int().min(1).max(7).optional(),
    requireActiveDirect: z.boolean(),
    requireKycDirect: z.boolean(),
    requireEmailVerifiedDirect: z.boolean(),
    enforceMatchingForPayout: z.boolean(),
    maxRewardPerActivityUsdt: z.string().regex(/^\d+(\.\d+)?$/).nullable().optional(),
    maxRewardPerUserDailyUsdt: z.string().regex(/^\d+(\.\d+)?$/).nullable().optional(),
    notes: z.string().max(1000).nullable().optional(),
  }),
]);

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, { rateLimitKey: "admin:referrals:post", maxRequests: 25 });
  if (blocked) return blocked;

  try {
    const session = await requirePermission("referrals.read");
    const body = await req.json();
    const parsed = refActionSchema.parse(body);

    if (parsed.action === "configure_level") {
      await requirePermission("referrals.manage");
      const res = await configureReferralLevelGovernance({
        level: parsed.level,
        approvedPercentage: parsed.approvedPercentage,
        isActive: parsed.isActive,
        legalApprovalRef:
          parsed.legalApprovalRef?.trim() ||
          (parsed.isActive ? `SUPERADMIN-REF-L${parsed.level}` : undefined),
        fundingSourceDescription:
          parsed.fundingSourceDescription?.trim() ||
          (parsed.isActive ? "Authorized Platform Revenue Pool" : undefined),
        adminUserId: session.userId,
      });
      return NextResponse.json(res);
    }

    if (parsed.action === "update_matching_rule") {
      assertHierarchyAccess(session, "matching_rules");
      const res = await updateMatchingRulePolicy({
        policyMode: parsed.policyMode,
        directCountingMode: parsed.directCountingMode,
        ratioDirectPerActivity: parsed.ratioDirectPerActivity,
        maxCommissionLevel: parsed.maxCommissionLevel,
        requireActiveDirect: parsed.requireActiveDirect,
        requireKycDirect: parsed.requireKycDirect,
        requireEmailVerifiedDirect: parsed.requireEmailVerifiedDirect,
        enforceMatchingForPayout: parsed.enforceMatchingForPayout,
        maxRewardPerActivityUsdt: parsed.maxRewardPerActivityUsdt ?? null,
        maxRewardPerUserDailyUsdt: parsed.maxRewardPerUserDailyUsdt ?? null,
        notes: parsed.notes ?? null,
        adminUserId: session.userId,
        actorRole: session.primaryRole,
      });
      return NextResponse.json(res);
    }

    if (parsed.decision === "suspend") {
      assertHierarchyAccess(session, "eligibility");
    } else {
      assertHierarchyAccess(session, "commissions_manage");
    }

    const res = await approveAndCreditReferralReward({
      rewardId: parsed.rewardId,
      adminUserId: session.userId,
      decision: parsed.decision,
      reason: parsed.reason,
    });
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
