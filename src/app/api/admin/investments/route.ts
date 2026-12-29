import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { withSystemContext } from "@/lib/db/pool";
import {
  adminReviewInvestmentApplication,
  createDraftInvestmentProduct,
  createDraftProductSchema,
  matureInvestmentPosition,
  postApprovedDistribution,
  recordProductGovernanceApproval,
  settleDueDailyRoiDistributions,
} from "@/lib/investments/service";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

export async function GET() {
  try {
    await requirePermission("investments.manage");
    try {
      await settleDueDailyRoiDistributions();
    } catch (err) {
      console.error("[api/admin/investments] Daily ROI catch-up check failed:", err);
    }
    const data = await withSystemContext(async (client) => {
      const products = await client.query(
        `SELECT id, code, name, description, currency,
                minimum_investment::text, maximum_investment::text,
                duration_days, distribution_frequency, proposed_rate_percent::text,
                approved_return_methodology, risk_classification, principal_repayment_policy,
                status, is_active, legal_approved, legal_approval_ref,
                financial_approved, financial_approval_ref, funding_model_approved,
                funding_source_policy, created_at::text
         FROM public.investment_products
         ORDER BY created_at DESC`
      );

      const applications = await client.query(
        `SELECT a.id, a.user_id, u.email AS user_email, p.name AS product_name,
                a.amount::text, a.jurisdiction_code, a.status, a.rejection_reason,
                a.created_at::text
         FROM public.investment_applications a
         JOIN public.users u ON u.id = a.user_id
         JOIN public.investment_products p ON p.id = a.product_id
         ORDER BY a.created_at DESC
         LIMIT 100`
      );

      const positions = await client.query(
        `SELECT pos.id, pos.user_id, u.email AS user_email, p.name AS product_name,
                pos.principal_amount::text, pos.approved_rate_percent::text,
                pos.total_distributions_paid::text, pos.status,
                pos.started_at::text, pos.maturity_at::text, pos.principal_returned
         FROM public.investment_positions pos
         JOIN public.users u ON u.id = pos.user_id
         JOIN public.investment_products p ON p.id = pos.product_id
         ORDER BY pos.created_at DESC
         LIMIT 100`
      );

      return {
        products: products.rows,
        applications: applications.rows,
        positions: positions.rows,
      };
    });

    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

const invActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_draft"),
    payload: createDraftProductSchema,
  }),
  z.object({
    action: z.literal("governance"),
    productId: z.string().uuid(),
    approvalType: z.enum(["legal", "financial_and_funding", "activate", "pause"]),
    approvalRef: z.string().optional(),
    fundingSourcePolicy: z.string().optional(),
    reason: z.string().optional(),
  }),
  z.object({
    action: z.literal("review_application"),
    applicationId: z.string().uuid(),
    decision: z.enum(["approve", "reject"]),
    reason: z.string().optional(),
  }),
  z.object({
    action: z.literal("post_distribution"),
    positionId: z.string().uuid(),
    amount: z.string().regex(/^\d+(\.\d+)?$/),
    fundingSourceReference: z.string().trim().min(4),
  }),
  z.object({
    action: z.literal("mature_position"),
    positionId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("run_daily_roi"),
  }),
]);

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, { rateLimitKey: "admin:investments:post", maxRequests: 25 });
  if (blocked) return blocked;

  try {
    const body = await req.json();
    const parsed = invActionSchema.parse(body);

    if (parsed.action === "create_draft") {
      const session = await requirePermission("investments.manage");
      const res = await createDraftInvestmentProduct(session.userId, parsed.payload);
      return NextResponse.json(res, { status: 201 });
    }

    if (parsed.action === "governance") {
      const perm =
        parsed.approvalType === "activate" || parsed.approvalType === "legal"
          ? "investments.activate"
          : "investments.manage";
      const session = await requirePermission(perm);
      const res = await recordProductGovernanceApproval({
        productId: parsed.productId,
        adminUserId: session.userId,
        approvalType: parsed.approvalType,
        approvalRef: parsed.approvalRef,
        fundingSourcePolicy: parsed.fundingSourcePolicy,
        reason: parsed.reason,
      });
      return NextResponse.json(res);
    }

    if (parsed.action === "review_application") {
      const session = await requirePermission("investments.manage");
      const res = await adminReviewInvestmentApplication({
        applicationId: parsed.applicationId,
        adminUserId: session.userId,
        decision: parsed.decision,
        reason: parsed.reason,
      });
      return NextResponse.json(res);
    }

    if (parsed.action === "post_distribution") {
      const session = await requirePermission("ledger.adjust");
      const res = await postApprovedDistribution({
        positionId: parsed.positionId,
        amount: parsed.amount,
        fundingSourceReference: parsed.fundingSourceReference,
        adminUserId: session.userId,
      });
      return NextResponse.json(res);
    }

    if (parsed.action === "run_daily_roi") {
      const session = await requirePermission("investments.manage");
      const res = await settleDueDailyRoiDistributions({
        initiatedByAdminId: session.userId,
      });
      return NextResponse.json(res);
    }

    const session = await requirePermission("investments.manage");
    const res = await matureInvestmentPosition({
      positionId: parsed.positionId,
      adminUserId: session.userId,
    });
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
