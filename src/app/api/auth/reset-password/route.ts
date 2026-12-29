import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { completePasswordReset } from "@/lib/auth/service";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

const resetSchema = z
  .object({
    token: z.string().min(10),
    password: z
      .string()
      .min(10)
      .max(128)
      .regex(/[A-Z]/, "Must contain uppercase letter")
      .regex(/[a-z]/, "Must contain lowercase letter")
      .regex(/[0-9]/, "Must contain digit"),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, {
    rateLimitKey: "auth:reset-password",
    maxRequests: 10,
    windowMs: 60_000,
  });
  if (blocked) return blocked;

  try {
    const body = await req.json();
    const { token, password } = resetSchema.parse(body);
    await completePasswordReset(token, password);
    return NextResponse.json({
      message: "Password reset successfully. Please sign in with your new credentials.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
