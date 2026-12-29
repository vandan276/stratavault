import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyEmailToken } from "@/lib/auth/service";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

const verifySchema = z.object({ token: z.string().min(10) });

export async function GET(req: NextRequest) {
  try {
    const token = req.nextUrl.searchParams.get("token");
    if (!token) {
      return NextResponse.json({ error: "Missing verification token." }, { status: 400 });
    }
    const res = await verifyEmailToken(token);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, { rateLimitKey: "auth:verify-email", maxRequests: 20 });
  if (blocked) return blocked;
  try {
    const body = await req.json();
    const { token } = verifySchema.parse(body);
    const res = await verifyEmailToken(token);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
