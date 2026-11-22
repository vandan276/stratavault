import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { addAllowlistedWithdrawalAddress } from "@/lib/withdrawals/service";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

const allowlistSchema = z.object({
  network: z.literal("BEP20", {
    message: "Only USDT (BEP20 / BNB Smart Chain) addresses are supported. TRC20 is not allowed.",
  }),
  address: z.string().trim().min(20).max(128),
  label: z.string().trim().min(2).max(60),
  totpCode: z.string().trim().optional(),
});

export async function POST(req: NextRequest) {
  const blocked = enforceApiSecurity(req, { rateLimitKey: "withdrawals:allowlist", maxRequests: 10 });
  if (blocked) return blocked;

  try {
    const session = await requireSession();
    const body = await req.json();
    const parsed = allowlistSchema.parse(body);

    const res = await addAllowlistedWithdrawalAddress({
      userId: session.userId,
      ...parsed,
    });
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
