import { NextRequest, NextResponse } from "next/server";
import { requireAnyAdminRole } from "@/lib/auth/session";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";
import { reclaimBnbToMaster } from "@/lib/bep20-gateway/sweeper";

export const maxDuration = 60;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const blocked = await enforceApiSecurity(req, {
    rateLimitKey: "v1:admin:bep20-reclaim-bnb",
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (blocked) return blocked;

  try {
    const admin = await requireAnyAdminRole(["super_admin", "finance_admin"]);
    const { id } = await context.params;
    const result = await reclaimBnbToMaster(id, admin.userId);
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return handleApiError(err);
  }
}
