import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { verifyAndProgressDeposit } from "@/lib/deposits/service";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

const verifySchema = z.object({
  depositId: z.string().uuid(),
  txHash: z.string().trim().min(20).max(128),
});

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, { rateLimitKey: "deposits:verify", maxRequests: 20 });
  if (blocked) return blocked;

  try {
    const session = await requireSession();
    const body = await req.json();
    const parsed = verifySchema.parse(body);

    const result = await verifyAndProgressDeposit({
      depositId: parsed.depositId,
      txHash: parsed.txHash,
      actorUserId: session.userId,
      enforceOwnerId: session.userId,
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
