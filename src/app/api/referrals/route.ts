import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { getUserReferralDashboard } from "@/lib/referrals/service";
import { handleApiError } from "@/lib/security/http";

export async function GET() {
  try {
    const session = await requireSession();
    const data = await getUserReferralDashboard(session.userId);
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}
