import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { withSystemContext } from "@/lib/db/pool";
import { adminReviewKycSubmission } from "@/lib/compliance/service";
import { recordAdminAction } from "@/lib/audit/logger";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

export async function GET() {
  try {
    await requirePermission("kyc.review");
    const data = await withSystemContext(async (client) => {
      const kycQueue = await client.query(
        `SELECT k.id, k.user_id, u.email AS user_email, p.full_name,
                p.country_code, k.submission_number, k.document_type,
                k.document_country, k.document_number_last4,
                k.sanctions_screening_status, k.status, k.rejection_reason,
                k.created_at::text
         FROM public.user_kyc k
         JOIN public.users u ON u.id = k.user_id
         JOIN public.user_profiles p ON p.user_id = u.id
         ORDER BY CASE WHEN k.status IN ('pending', 'under_review') THEN 0 ELSE 1 END,
                  k.created_at DESC
         LIMIT 100`
      );

      const alerts = await client.query(
        `SELECT a.id, a.user_id, u.email AS user_email, a.alert_type,
                a.severity, a.status, a.title, a.description,
                a.sar_reference, a.resolution_notes, a.created_at::text
         FROM public.compliance_alerts a
         LEFT JOIN public.users u ON u.id = a.user_id
         ORDER BY CASE WHEN a.status IN ('open', 'investigating') THEN 0 ELSE 1 END,
                  a.created_at DESC
         LIMIT 100`
      );

      return {
        kycSubmissions: kycQueue.rows,
        complianceAlerts: alerts.rows,
      };
    });
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

const complianceActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("review_kyc"),
    kycId: z.string().uuid(),
    decision: z.enum(["approved", "rejected"]),
    reason: z.string().optional(),
  }),
  z.object({
    action: z.literal("update_alert"),
    alertId: z.string().uuid(),
    status: z.enum(["investigating", "resolved_clear", "escalated_sar", "dismissed"]),
    sarReference: z.string().optional(),
    resolutionNotes: z.string().trim().min(5),
  }),
]);

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, { rateLimitKey: "admin:compliance:post", maxRequests: 25 });
  if (blocked) return blocked;

  try {
    const body = await req.json();
    const parsed = complianceActionSchema.parse(body);

    if (parsed.action === "review_kyc") {
      const session = await requirePermission("kyc.review");
      const res = await adminReviewKycSubmission({
        kycId: parsed.kycId,
        adminUserId: session.userId,
        decision: parsed.decision,
        reason: parsed.reason,
      });
      return NextResponse.json(res);
    }

    const session = await requirePermission("compliance.manage");
    await withSystemContext(async (client) => {
      await client.query(
        `UPDATE public.compliance_alerts
         SET status = $1,
             sar_reference = COALESCE($2, sar_reference),
             resolution_notes = $3,
             resolved_by = $4,
             resolved_at = CASE WHEN $1 IN ('resolved_clear', 'escalated_sar', 'dismissed') THEN NOW() ELSE resolved_at END
         WHERE id = $5`,
        [
          parsed.status,
          parsed.sarReference ?? null,
          parsed.resolutionNotes,
          session.userId,
          parsed.alertId,
        ]
      );
      await recordAdminAction(client, {
        adminUserId: session.userId,
        actionType: "compliance_alert_updated",
        targetType: "compliance_alert",
        targetId: parsed.alertId,
        reason: parsed.resolutionNotes,
        newState: { status: parsed.status, sarReference: parsed.sarReference ?? null },
      });
    });

    return NextResponse.json({ alertId: parsed.alertId, status: parsed.status });
  } catch (err) {
    return handleApiError(err);
  }
}
