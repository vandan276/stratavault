import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { enableTotpForUser } from "@/lib/auth/service";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

const verifySchema = z.object({ code: z.string().trim().length(6) });

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, { rateLimitKey: "auth:mfa:verify", maxRequests: 15 });
  if (blocked) return blocked;

  try {
    const session = await requireSession();
    const body = await req.json();
    const { code } = verifySchema.parse(body);
    const res = await enableTotpForUser(session.userId, session.sessionId, code);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
