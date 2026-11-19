import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import {
  getAdminUserCompleteDownline,
  getAdminUserHierarchyDetail,
} from "@/lib/referrals/hierarchy";
import { assertHierarchyAccess } from "@/lib/referrals/permissions";
import { getClientIp, handleApiError } from "@/lib/security/http";

const uuidSchema = z.string().uuid("Invalid user ID.");

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ userId: string }> }
) {
  try {
    const session = await requirePermission("referrals.read");
    const { userId } = await context.params;
    const validUserId = uuidSchema.parse(userId);
    const view = req.nextUrl.searchParams.get("view") ?? "detail";

    if (view === "downline") {
      assertHierarchyAccess(session, "complete");
      const page = Number(req.nextUrl.searchParams.get("page") || "1");
      const limit = Number(req.nextUrl.searchParams.get("limit") || "50");
      const depthParam = req.nextUrl.searchParams.get("depth");
      const depth =
        depthParam && depthParam !== "all" && Number.isInteger(Number(depthParam))
          ? Number(depthParam)
          : null;

      const data = await getAdminUserCompleteDownline({
        targetUserId: validUserId,
        page,
        limit,
        depth,
        actor: {
          userId: session.userId,
          role: session.primaryRole,
          ipAddress: getClientIp(req),
        },
      });
      return NextResponse.json(data);
    }

    const capabilities = assertHierarchyAccess(session, "restricted_user");
    const detail = await getAdminUserHierarchyDetail({
      targetUserId: validUserId,
      capabilities,
      actor: {
        userId: session.userId,
        role: session.primaryRole,
        ipAddress: getClientIp(req),
      },
    });
    return NextResponse.json(detail);
  } catch (err) {
    return handleApiError(err);
  }
}
