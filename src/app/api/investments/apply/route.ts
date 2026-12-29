import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { submitInvestmentApplication } from "@/lib/investments/service";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

const applySchema = z.object({
  productId: z.string().uuid(),
  amount: z.string().trim().regex(/^\d+(\.\d+)?$/),
  disclosureAccepted: z.boolean(),
});

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, { rateLimitKey: "investments:apply", maxRequests: 15 });
  if (blocked) return blocked;

  try {
    const session = await requireSession();
    const body = await req.json();
    const parsed = applySchema.parse(body);
    const result = await submitInvestmentApplication(session.userId, parsed);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
