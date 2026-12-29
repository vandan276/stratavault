import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requestPasswordReset } from "@/lib/auth/service";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

const forgotSchema = z.object({ email: z.string().trim().email() });

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, {
    rateLimitKey: "auth:forgot-password",
    maxRequests: 10,
    windowMs: 60_000,
  });
  if (blocked) return blocked;

  try {
    const body = await req.json();
    const { email } = forgotSchema.parse(body);
    const result = await requestPasswordReset(email);
    return NextResponse.json({
      message: "If an account exists for that email address, a password reset link has been sent.",
      ...result,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
