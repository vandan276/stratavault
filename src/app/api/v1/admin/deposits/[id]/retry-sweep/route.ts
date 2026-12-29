import { NextRequest, NextResponse } from "next/server";
import { requireAnyAdminRole } from "@/lib/auth/session";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";
import { sweepSessionToMaster } from "@/lib/bep20-gateway/sweeper";

export const maxDuration = 60;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const blocked = await enforceApiSecurity(req, {
    rateLimitKey: "v1:admin:bep20-retry-sweep",
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (blocked) return blocked;

  try {
    await requireAnyAdminRole(["super_admin", "finance_admin"]);
    const { id } = await context.params;
    const result = await sweepSessionToMaster(id);
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return handleApiError(err);
  }
}
