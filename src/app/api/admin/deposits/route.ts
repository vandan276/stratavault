import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { withSystemContext } from "@/lib/db/pool";
import { adminResolveDepositReview } from "@/lib/deposits/service";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("deposits.read");
    const network = req.nextUrl.searchParams.get("network") ?? "";
    const txHash = req.nextUrl.searchParams.get("txHash")?.trim() ?? "";

    const data = await withSystemContext(async (client) => {
      const res = await client.query<{
        id: string;
        user_id: string;
        user_email: string;
        network: string;
        expected_amount: string | null;
        received_amount: string | null;
        tx_hash: string | null;
        confirmations: number;
        required_confirmations: number;
        status: string;
        discrepancy_type: string;
        review_notes: string | null;
        created_at: string;
      }>(
        `SELECT
          d.id, d.user_id, u.email AS user_email, d.network,
          d.expected_amount::text, d.received_amount::text, d.tx_hash,
          d.confirmations, d.required_confirmations, d.status,
          d.discrepancy_type, d.review_notes, d.created_at::text
         FROM public.crypto_deposits d
         JOIN public.users u ON u.id = d.user_id
         WHERE ($1 = '' OR d.network = $1)
           AND ($2 = '' OR d.tx_hash ILIKE $3)
         ORDER BY d.created_at DESC
         LIMIT 100`,
        [network, txHash, `%${txHash}%`]
      );
      return { deposits: res.rows };
    });

    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

const resolveSchema = z.object({
  depositId: z.string().uuid(),
  decision: z.enum(["credit_verified_amount", "mark_failed"]),
  notes: z.string().trim().min(5),
});

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, { rateLimitKey: "admin:deposits:post", maxRequests: 20 });
  if (blocked) return blocked;

  try {
    const session = await requirePermission("deposits.review");
    const body = await req.json();
    const parsed = resolveSchema.parse(body);

    const res = await adminResolveDepositReview({
      depositId: parsed.depositId,
      adminUserId: session.userId,
      decision: parsed.decision,
      notes: parsed.notes,
    });
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
