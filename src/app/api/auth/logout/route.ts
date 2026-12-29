import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookie, getCurrentSession } from "@/lib/auth/session";
import { revokeSessionById } from "@/lib/auth/service";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, {
    rateLimitKey: "auth:logout",
    maxRequests: 30,
  });
  if (blocked) return blocked;

  try {
    const session = await getCurrentSession();
    if (session) {
      await revokeSessionById(session.userId, session.sessionId);
    }
    await clearSessionCookie();
    return NextResponse.json({ signedOut: true });
  } catch (err) {
    return handleApiError(err);
  }
}
