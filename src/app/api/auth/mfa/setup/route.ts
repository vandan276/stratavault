import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { beginTotpSetup } from "@/lib/auth/service";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, { rateLimitKey: "auth:mfa:setup", maxRequests: 10 });
  if (blocked) return blocked;

  try {
    const session = await requireSession();
    const result = await beginTotpSetup(session.userId, session.email);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
