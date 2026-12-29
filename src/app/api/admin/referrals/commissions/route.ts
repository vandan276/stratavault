import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { getAdminCommissionManagement } from "@/lib/referrals/hierarchy";
import {
  recordEligibleReferralActivity,
  reverseOrInvalidateReferralActivity,
  updateMatchingRulePolicy,
} from "@/lib/referrals/matching";
import { approveAndCreditReferralReward } from "@/lib/referrals/service";
import { assertHierarchyAccess } from "@/lib/referrals/permissions";
import {
  enforceApiSecurity,
  getClientIp,
  handleApiError,
} from "@/lib/security/http";

export async function GET(req: NextRequest) {
  try {
    const session = await requirePermission("referrals.read");
    const caps = assertHierarchyAccess(session, "commissions_read");

    const sp = req.nextUrl.searchParams;
    const levelRaw = sp.get("level");
    const level =
      levelRaw && levelRaw !== "all" && Number.isInteger(Number(levelRaw))
        ? Number(levelRaw)
        : null;

    const data = await getAdminCommissionManagement(
      {
        userSearch: sp.get("user")?.trim() || undefined,
        level,
        dateFrom: sp.get("dateFrom") || undefined,
        dateTo: sp.get("dateTo") || undefined,
        rewardStatus: sp.get("rewardStatus") || undefined,
        qualificationStatus: sp.get("qualificationStatus") || undefined,
        page: Number(sp.get("page") || "1"),
        limit: Number(sp.get("limit") || "30"),
      },
      {
        userId: session.userId,
        role: session.primaryRole,
        ipAddress: getClientIp(req),
      }
    );

    return NextResponse.json({
      ...data,
      capabilities: caps,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const commissionActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("review_reward"),
    rewardId: z.string().uuid(),
    decision: z.enum(["approve_and_credit", "reject", "reverse", "suspend"]),
    reason: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal("record_activity"),
    sourceUserId: z.string().uuid(),
    activityReferenceId: z.string().trim().min(3).max(120),
    activityType: z.enum([
      "approved_platform_fee_share",
      "approved_revenue_distribution_share",
      "approved_service_revenue",
      "verified_product_revenue",
    ]),
    eligibleRevenueAmount: z.string().regex(/^\d+(\.\d+)?$/),
    fundingSourceReference: z.string().trim().min(3).max(160),
    status: z.enum(["eligible", "ineligible", "pending_verification"]).optional(),
  }),
  z.object({
    action: z.literal("reverse_activity"),
    activityId: z.string().uuid(),
    targetStatus: z.enum(["reversed", "ineligible"]),
    reason: z.string().trim().min(3).max(500),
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
  const blocked = await enforceApiSecurity(req, {
    rateLimitKey: "admin:referrals:commissions:post",
    maxRequests: 25,
  });
  if (blocked) return blocked;

  try {
    const session = await requirePermission("referrals.read");
    const body = await req.json();
    const parsed = commissionActionSchema.parse(body);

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

    if (parsed.action === "record_activity") {
      assertHierarchyAccess(session, "commissions_manage");
      const res = await recordEligibleReferralActivity({
        sourceUserId: parsed.sourceUserId,
        activityReferenceId: parsed.activityReferenceId,
        activityType: parsed.activityType,
        eligibleRevenueAmount: parsed.eligibleRevenueAmount,
        fundingSourceReference: parsed.fundingSourceReference,
        status: parsed.status ?? "eligible",
        adminUserId: session.userId,
      });
      return NextResponse.json(res);
    }

    if (parsed.action === "reverse_activity") {
      assertHierarchyAccess(session, "eligibility");
      const res = await reverseOrInvalidateReferralActivity({
        activityId: parsed.activityId,
        targetStatus: parsed.targetStatus,
        reason: parsed.reason,
        adminUserId: session.userId,
        actorRole: session.primaryRole,
      });
      return NextResponse.json(res);
    }

    // review_reward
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
