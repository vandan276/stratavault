import { NextResponse } from "next/server";
import { requireAnyAdminRole } from "@/lib/auth/session";
import { getAdminOverviewMetrics } from "@/lib/data/admin-queries";
import { handleApiError } from "@/lib/security/http";

export async function GET() {
  try {
    await requireAnyAdminRole();
    const data = await getAdminOverviewMetrics();
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}
