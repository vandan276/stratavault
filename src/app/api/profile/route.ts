import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { updateUserProfile, updateUserProfileSchema } from "@/lib/auth/service";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

export async function PATCH(req: NextRequest) {
  const blocked = enforceApiSecurity(req, { rateLimitKey: "profile:update", maxRequests: 20 });
  if (blocked) return blocked;

  try {
    const session = await requireSession();
    const body = await req.json();
    const parsed = updateUserProfileSchema.parse(body);
    const result = await updateUserProfile(session.userId, parsed);

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
