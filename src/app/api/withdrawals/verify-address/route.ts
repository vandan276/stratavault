import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";
import { verifyBep20UsdtBeneficiaryAddress } from "@/lib/bep20-gateway/address-verifier";

export const maxDuration = 30;

const verifySchema = z.object({
  address: z.string().trim().min(10).max(128),
});

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, {
    rateLimitKey: "withdrawals:verify-address",
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (blocked) return blocked;

  try {
    await requireSession();
    const body = await req.json();
    const { address } = verifySchema.parse(body);

    const verification = await verifyBep20UsdtBeneficiaryAddress(address);
    return NextResponse.json({ verification });
  } catch (err) {
    return handleApiError(err);
  }
}
