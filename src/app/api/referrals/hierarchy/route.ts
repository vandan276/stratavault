import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import {
  getUserTeamDownline,
  getUserTeamHierarchy,
} from "@/lib/referrals/hierarchy";
import { handleApiError } from "@/lib/security/http";

export async function GET(req: NextRequest) {
  try {
    const session = await requireSession();
    const { searchParams } = new URL(req.url);

    const view = searchParams.get("view") ?? "";
    const page = Number(searchParams.get("page") ?? "1") || 1;
    const limit = Number(searchParams.get("limit") ?? "25") || 25;

    if (view === "downline") {
      const targetUserId = searchParams.get("targetUserId") || session.userId;
      const depthRaw = searchParams.get("depth") ?? "all";
      const depth =
        depthRaw === "all" || !depthRaw ? "all" : Number(depthRaw) || "all";

      const result = await getUserTeamDownline({
        viewerUserId: session.userId,
        targetUserId,
        depth,
        page,
        limit,
      });
      return NextResponse.json(result);
    }

    const levelRaw = searchParams.get("level") ?? "";
    const level: number | "8+" | null =
      levelRaw === "8+"
        ? "8+"
        : levelRaw && Number(levelRaw) >= 1
        ? Number(levelRaw)
        : null;

    const data = await getUserTeamHierarchy({
      viewerUserId: session.userId,
      parentUserId: searchParams.get("parentUserId") || null,
      search: searchParams.get("search") || undefined,
      level,
      matchingStatus: searchParams.get("matchingStatus") || undefined,
      accountStatus: searchParams.get("accountStatus") || undefined,
      page,
      limit,
      includeAnalytics: searchParams.get("includeAnalytics") === "true",
    });

    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}
