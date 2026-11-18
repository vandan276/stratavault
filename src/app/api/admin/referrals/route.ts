import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { withSystemContext } from "@/lib/db/pool";
import {
  approveAndCreditReferralReward,
  configureReferralLevelGovernance,
} from "@/lib/referrals/service";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

export async function GET() {
  try {
    await requirePermission("referrals.read");
    const data = await withSystemContext(async (client) => {
      const levels = await client.query(
        `SELECT level, proposed_percentage::text, approved_percentage::text,
                is_active, eligibility_rule, legal_approved, legal_approval_ref,
                funding_source_verified, funding_source_description
         FROM public.referral_levels
         ORDER BY level ASC`
      );

      const rewards = await client.query(
        `SELECT r.id, u_ben.email AS beneficiary_email, u_src.email AS source_email,
                r.level, r.activity_type, r.funding_source_reference,
                r.base_eligible_amount::text, r.reward_rate_percent::text,
                r.reward_amount::text, r.status, r.created_at::text
         FROM public.referral_rewards r
         JOIN public.users u_ben ON u_ben.id = r.beneficiary_user_id
         JOIN public.users u_src ON u_src.id = r.source_user_id
         ORDER BY r.created_at DESC
         LIMIT 100`
      );

      const relationships = await client.query(
        `SELECT COUNT(*)::text AS total_links,
                COUNT(*) FILTER (WHERE level = 1)::text AS direct_links
         FROM public.referrals`
      );

      return {
        levels: levels.rows,
        rewards: rewards.rows,
        stats: relationships.rows[0],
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
    decision: z.enum(["approve_and_credit", "suspend"]),
    reason: z.string().optional(),
  }),
]);

export async function POST(req: NextRequest) {
  const blocked = enforceApiSecurity(req, { rateLimitKey: "admin:referrals:post", maxRequests: 25 });
  if (blocked) return blocked;

  try {
    const session = await requirePermission("referrals.manage");
    const body = await req.json();
    const parsed = refActionSchema.parse(body);

    if (parsed.action === "configure_level") {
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
