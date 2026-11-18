import { NextRequest, NextResponse } from "next/server";
import { registerSchema, registerUser } from "@/lib/auth/service";
import {
  enforceApiSecurity,
  getClientIp,
  getUserAgent,
  handleApiError,
} from "@/lib/security/http";

export async function POST(req: NextRequest) {
  const blocked = enforceApiSecurity(req, {
    rateLimitKey: "auth:register",
    maxRequests: 15,
    windowMs: 60_000,
  });
  if (blocked) return blocked;

  try {
    const body = await req.json();
    const parsed = registerSchema.parse(body);
    const result = await registerUser(parsed, {
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    return NextResponse.json(
      {
        message: "Account registered successfully. Please verify your email address.",
        ...result,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
