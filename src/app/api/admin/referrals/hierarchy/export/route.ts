import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth/session";
import {
  exportAdminHierarchyReport,
  type HierarchyFilterParams,
} from "@/lib/referrals/hierarchy";
import { assertHierarchyAccess } from "@/lib/referrals/permissions";
import { getClientIp, handleApiError } from "@/lib/security/http";

function parseCommissionLevel(raw: string | null): number | "8+" | null {
  if (!raw || raw === "all") return null;
  if (raw === "8+") return "8+";
  const n = Number(raw);
  if (Number.isInteger(n) && n >= 1 && n <= 7) return n;
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const session = await requirePermission("referrals.read");
    assertHierarchyAccess(session, "export");

    const sp = req.nextUrl.searchParams;
    const format = sp.get("format") === "xlsx" ? "xlsx" : "csv";

    const filters: HierarchyFilterParams = {
      parentUserId: sp.get("parentUserId") || null,
      search: sp.get("search")?.trim() || undefined,
      registeredFrom: sp.get("registeredFrom") || undefined,
      registeredTo: sp.get("registeredTo") || undefined,
      accountStatus: sp.get("accountStatus") || undefined,
      kycStatus: sp.get("kycStatus") || undefined,
      commissionLevel: parseCommissionLevel(sp.get("commissionLevel")),
      matchingStatus: sp.get("matchingStatus") || undefined,
      hasEligibleActivity:
        (sp.get("hasEligibleActivity") as "yes" | "no" | "" | null) || undefined,
      country: sp.get("country") || undefined,
    };

    const exported = await exportAdminHierarchyReport(filters, format, {
      userId: session.userId,
      role: session.primaryRole,
      ipAddress: getClientIp(req),
    });

    return new NextResponse(new Uint8Array(exported.buffer), {
      status: 200,
      headers: {
        "Content-Type": exported.contentType,
        "Content-Disposition": `attachment; filename="${exported.filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
