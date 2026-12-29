import { NextRequest, NextResponse } from "next/server";
import { registerSchema, registerUser } from "@/lib/auth/service";
import {
  verifyAndConsumeRegistrationOtp,
  verifyRegistrationOtpSchema,
} from "@/lib/auth/registration-otp";
import {
  enforceApiSecurity,
  getClientIp,
  getUserAgent,
  handleApiError,
} from "@/lib/security/http";

export async function POST(req: NextRequest) {
  // Block headless script/bot registration probes lacking browser Origin/Referer in production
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
    rateLimitKey: "auth:register",
    maxRequests: 10,
    windowMs: 15 * 60_000,
  });
  if (blocked) return blocked;

  try {
    const body = await req.json();
    const parsed = registerSchema.parse(body);
    const otpInput = verifyRegistrationOtpSchema.parse(body);

    await verifyAndConsumeRegistrationOtp({
      otpChallengeId: otpInput.otpChallengeId,
      email: parsed.email,
      otpCode: otpInput.otpCode,
    });

    const result = await registerUser(parsed, {
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    return NextResponse.json(
      {
        message: "Email verified and account created successfully. You can sign in right away.",
        ...result,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
