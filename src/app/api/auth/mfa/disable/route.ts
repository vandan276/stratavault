import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { disableTotpForUser } from "@/lib/auth/service";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

const disableSchema = z.object({
  currentPassword: z.string().min(1),
  code: z.string().trim().length(6),
});

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, { rateLimitKey: "auth:mfa:disable", maxRequests: 10 });
  if (blocked) return blocked;

  try {
    const session = await requireSession();
    const body = await req.json();
    const { currentPassword, code } = disableSchema.parse(body);
    const res = await disableTotpForUser(session.userId, currentPassword, code);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
