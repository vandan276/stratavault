import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { saveVerifiedBeneficiaryAddress } from "@/lib/withdrawals/otp";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

export const maxDuration = 30;

const allowlistSchema = z.object({
  network: z.literal("BEP20", {
    message:
      "Only USDT (BEP20 / BNB Smart Chain) addresses are supported. TRC20 is not allowed.",
  }),
  address: z.string().trim().min(20).max(128),
  label: z.string().trim().min(2).max(60),
  totpCode: z.string().trim().optional(),
});

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, {
    rateLimitKey: "withdrawals:allowlist",
    maxRequests: 10,
  });
  if (blocked) return blocked;

  try {
    const session = await requireSession();
    const body = await req.json();
    const parsed = allowlistSchema.parse(body);

    const res = await saveVerifiedBeneficiaryAddress({
      userId: session.userId,
      address: parsed.address,
      label: parsed.label,
    });
    return NextResponse.json(
      {
        addressId: res.beneficiary.id,
        network: "BEP20",
        address: res.beneficiary.address,
        beneficiary: res.beneficiary,
        verification: res.verification,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
