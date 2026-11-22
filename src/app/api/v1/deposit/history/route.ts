import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { handleApiError } from "@/lib/security/http";
import { listUserBep20DepositHistory } from "@/lib/bep20-gateway/sessions";

export async function GET(req: NextRequest) {
  try {
    const session = await requireSession();
    const status = req.nextUrl.searchParams.get("status") ?? undefined;
    const search = req.nextUrl.searchParams.get("search") ?? undefined;
    const limitParam = req.nextUrl.searchParams.get("limit");
    const limit = limitParam ? Number(limitParam) : 100;

    const deposits = await listUserBep20DepositHistory(
      session.userId,
      {
        status,
        search,
        limit: Number.isFinite(limit) ? limit : 100,
      },
      session.primaryRole
    );

    return NextResponse.json({ deposits });
  } catch (err) {
    return handleApiError(err);
  }
}
