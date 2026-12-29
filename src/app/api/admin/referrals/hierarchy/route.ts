import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import {
  changeUserSponsorAuthorized,
  getAdminHierarchyAnalytics,
  getAdminHierarchyNodes,
  type HierarchyFilterParams,
} from "@/lib/referrals/hierarchy";
import { setUserMatchingOverride } from "@/lib/referrals/matching";
import {
  assertHierarchyAccess,
  getReferralAdminCapabilities,
} from "@/lib/referrals/permissions";
import {
  AppError,
  enforceApiSecurity,
  getClientIp,
  handleApiError,
} from "@/lib/security/http";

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
    const caps = getReferralAdminCapabilities(session);

    if (!caps.canViewCompleteHierarchy && !caps.canViewRestrictedUserReferrals) {
      throw new AppError("Access denied to referral hierarchy.", 403, "HIERARCHY_ACCESS_DENIED");
    }

    const sp = req.nextUrl.searchParams;
    const search = sp.get("search")?.trim() ?? "";

    // Support Admin has restricted access: can search specific users only, not browse entire platform hierarchy
    if (caps.isRestrictedSupportView && !search) {
      return NextResponse.json({
        nodes: [],
        pagination: { page: 1, limit: 25, total: 0, totalPages: 1, hasMore: false },
        mode: "restricted_support",
        analytics: null,
        capabilities: caps,
        notice:
          "Support Admin role has restricted referral access. Search by User ID, Email, or Referral Code to view individual user referral status.",
      });
    }

    const filters: HierarchyFilterParams = {
      parentUserId: caps.isRestrictedSupportView ? null : sp.get("parentUserId") || null,
      search: search || undefined,
      registeredFrom: sp.get("registeredFrom") || undefined,
      registeredTo: sp.get("registeredTo") || undefined,
      accountStatus: sp.get("accountStatus") || undefined,
      kycStatus: sp.get("kycStatus") || undefined,
      commissionLevel: parseCommissionLevel(sp.get("commissionLevel")),
      matchingStatus: sp.get("matchingStatus") || undefined,
      hasEligibleActivity:
        (sp.get("hasEligibleActivity") as "yes" | "no" | "" | null) || undefined,
      country: sp.get("country") || undefined,
      page: Number(sp.get("page") || "1"),
      limit: Number(sp.get("limit") || "25"),
    };

    const result = await getAdminHierarchyNodes(filters, {
      userId: session.userId,
      role: session.primaryRole,
      ipAddress: getClientIp(req),
    });

    // Redact financial reward amounts for restricted support view
    const sanitizedNodes = caps.isRestrictedSupportView
      ? result.nodes.map((n) => ({
          ...n,
          approvedRewardsTotal: "Restricted",
          pendingRewardsTotal: "Restricted",
          unqualifiedRewardsTotal: "Restricted",
        }))
      : result.nodes;

    const includeAnalytics =
      sp.get("includeAnalytics") === "true" && caps.canViewCompleteHierarchy;
    const analytics = includeAnalytics ? await getAdminHierarchyAnalytics() : undefined;

    return NextResponse.json({
      ...result,
      nodes: sanitizedNodes,
      ...(analytics !== undefined ? { analytics } : {}),
      capabilities: caps,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const hierarchyMutationSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("set_matching_override"),
    targetUserId: z.string().uuid(),
    override: z.enum(["Under Review", "Suspended"]).nullable(),
    reason: z.string().trim().min(3).max(500),
  }),
  z.object({
    action: z.literal("change_sponsor"),
    targetUserId: z.string().uuid(),
    newSponsorUserId: z.string().uuid().nullable(),
    reason: z.string().trim().min(5).max(500),
  }),
]);

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, {
    rateLimitKey: "admin:referrals:hierarchy:post",
    maxRequests: 20,
  });
  if (blocked) return blocked;

  try {
    const session = await requirePermission("referrals.read");
    const body = await req.json();
    const parsed = hierarchyMutationSchema.parse(body);

    if (parsed.action === "set_matching_override") {
      assertHierarchyAccess(session, "eligibility");
      const snap = await setUserMatchingOverride({
        targetUserId: parsed.targetUserId,
        override: parsed.override,
        reason: parsed.reason,
        adminUserId: session.userId,
        actorRole: session.primaryRole,
      });
      return NextResponse.json({ snapshot: snap });
    }

    assertHierarchyAccess(session, "structure");
    const res = await changeUserSponsorAuthorized({
      targetUserId: parsed.targetUserId,
      newSponsorUserId: parsed.newSponsorUserId,
      reason: parsed.reason,
      adminUserId: session.userId,
      actorRole: session.primaryRole,
      ipAddress: getClientIp(req),
    });
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
