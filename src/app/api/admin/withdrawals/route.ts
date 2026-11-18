import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { withSystemContext } from "@/lib/db/pool";
import {
  adminReviewWithdrawal,
  settleApprovedWithdrawal,
} from "@/lib/withdrawals/service";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

export async function GET() {
  try {
    await requirePermission("withdrawals.read");
    const data = await withSystemContext(async (client) => {
      const res = await client.query<{
        id: string;
        user_id: string;
        user_email: string;
        kyc_status: string;
        network: string;
        amount: string;
        fee_amount: string;
        net_amount: string;
        destination_address: string;
        sanctions_check_status: string;
        risk_score: number;
        status: string;
        rejection_reason: string | null;
        tx_hash: string | null;
        created_at: string;
      }>(
        `SELECT
          w.id, w.user_id, u.email AS user_email, p.kyc_status,
          w.network, w.amount::text, w.fee_amount::text, w.net_amount::text,
          w.destination_address, w.sanctions_check_status, w.risk_score,
          w.status, w.rejection_reason, w.tx_hash, w.created_at::text
         FROM public.crypto_withdrawals w
         JOIN public.users u ON u.id = w.user_id
         JOIN public.user_profiles p ON p.user_id = u.id
         ORDER BY w.created_at DESC
         LIMIT 100`
      );
      return { withdrawals: res.rows };
    });
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

const wdActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("approve"),
    withdrawalId: z.string().uuid(),
    reason: z.string().trim().min(3),
  }),
  z.object({
    action: z.literal("reject"),
    withdrawalId: z.string().uuid(),
    reason: z.string().trim().min(5),
  }),
  z.object({
    action: z.literal("settle"),
    withdrawalId: z.string().uuid(),
    mode: z.enum(["external_kms", "manual_verified_hash"]),
    txHash: z.string().trim().optional(),
  }),
]);

export async function POST(req: NextRequest) {
  const blocked = enforceApiSecurity(req, { rateLimitKey: "admin:withdrawals:post", maxRequests: 25 });
  if (blocked) return blocked;

  try {
    const session = await requirePermission("withdrawals.approve");
    const body = await req.json();
    const parsed = wdActionSchema.parse(body);

    if (parsed.action === "approve" || parsed.action === "reject") {
      const res = await adminReviewWithdrawal({
        withdrawalId: parsed.withdrawalId,
        adminUserId: session.userId,
        decision: parsed.action,
        reason: parsed.reason,
      });
      return NextResponse.json(res);
    }

    const res = await settleApprovedWithdrawal({
      withdrawalId: parsed.withdrawalId,
      adminUserId: session.userId,
      mode: parsed.mode,
      txHash: parsed.txHash,
    });
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
