import { NextRequest, NextResponse } from "next/server";
import { requestRegistrationOtp } from "@/lib/auth/registration-otp";
import {
  enforceApiSecurity,
  getClientIp,
  getUserAgent,
  handleApiError,
} from "@/lib/security/http";

export async function POST(req: NextRequest) {
  if (
    process.env.NODE_ENV === "production" &&
    !req.headers.get("origin") &&
    !req.headers.get("referer")
  ) {
    return NextResponse.json(
      { error: "Direct automated registration requests are not allowed.", code: "ORIGIN_REQUIRED" },
      { status: 403 }
    );
  }

  const blocked = await enforceApiSecurity(req, {
    rateLimitKey: "auth:register:otp",
    maxRequests: 6,
    windowMs: 15 * 60_000,
  });
  if (blocked) return blocked;

  try {
    const body = await req.json();
    const result = await requestRegistrationOtp(body, {
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    return NextResponse.json({
      message: `A 6-digit verification code has been sent to ${result.maskedEmail}.`,
      ...result,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
