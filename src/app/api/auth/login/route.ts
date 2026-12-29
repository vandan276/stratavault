import { NextRequest, NextResponse } from "next/server";
import { loginSchema, loginUser } from "@/lib/auth/service";
import { setSessionCookie } from "@/lib/auth/session";
import {
  enforceApiSecurity,
  getClientIp,
  getUserAgent,
  handleApiError,
} from "@/lib/security/http";

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, {
    rateLimitKey: "auth:login",
    maxRequests: 25,
    windowMs: 60_000,
  });
  if (blocked) return blocked;

  try {
    const body = await req.json();
    const parsed = loginSchema.parse(body);
    const result = await loginUser(parsed, {
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    if (result.requiresMfa) {
      return NextResponse.json(
        {
          requiresMfa: true,
          message: "Two-factor authentication code required.",
        },
        { status: 200 }
      );
    }

    await setSessionCookie(result.session.rawToken, result.session.expiresAt);

    return NextResponse.json({
      requiresMfa: false,
      userId: result.userId,
      email: result.email,
      roles: result.roles,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
