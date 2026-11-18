import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { getUserDashboardData } from "@/lib/data/user-dashboard";
import { handleApiError } from "@/lib/security/http";

export async function GET() {
  try {
    const session = await requireSession();
    const data = await getUserDashboardData(session.userId, session.primaryRole);
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}
