import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAnyAdminRole } from "@/lib/auth/session";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";
import { getAdminBep20DepositSuite } from "@/lib/bep20-gateway/sessions";
import { scanActiveBep20Sessions } from "@/lib/bep20-gateway/listener";
import {
  getUniqueAddressesBnbSummary,
  reclaimAllUniqueAddressesBnbToMaster,
  reclaimBnbToMaster,
  sweepSessionToMaster,
} from "@/lib/bep20-gateway/sweeper";

export const maxDuration = 60;

const adminActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("scan_and_sweep") }),
  z.object({ action: z.literal("settle_session"), sessionId: z.string().uuid() }),
  z.object({ action: z.literal("retry_sweep"), sessionId: z.string().uuid() }),
  z.object({ action: z.literal("reclaim_bnb"), sessionId: z.string().uuid() }),
  z.object({ action: z.literal("reclaim_all_bnb") }),
]);

export async function GET(req: NextRequest) {
  try {
    await requireAnyAdminRole(["super_admin", "finance_admin", "compliance_officer", "auditor"]);
    const status = req.nextUrl.searchParams.get("status") ?? undefined;
    const sweepStatus = req.nextUrl.searchParams.get("sweepStatus") ?? undefined;
    const search = req.nextUrl.searchParams.get("search") ?? undefined;

    try {
      const [suite, bnbSummary] = await Promise.all([
        getAdminBep20DepositSuite({ status, sweepStatus, search }),
        getUniqueAddressesBnbSummary().catch(() => ({
          totalBnbBalance: "0",
          addressesWithBnbCount: 0,
          reclaimableAddressesCount: 0,
          totalScannedAddresses: 0,
          estimatedGasFeeBnb: "0.0000024",
          balancesBySession: {},
        })),
      ]);
      return NextResponse.json({ ...suite, bnbSummary });
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === "42P01") {
        return NextResponse.json({
          migrationPending: true,
          summary: {
            totalDepositedTodayUsdt: "0",
            totalSweptToMasterUsdt: "0",
            pendingSweepsCount: 0,
            totalUniqueAddressesGenerated: 0,
          },
          bnbSummary: {
            totalBnbBalance: "0",
            addressesWithBnbCount: 0,
            reclaimableAddressesCount: 0,
            totalScannedAddresses: 0,
            estimatedGasFeeBnb: "0.0000024",
            balancesBySession: {},
          },
          rows: [],
        });
      }
      throw err;
    }
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, {
    rateLimitKey: "v1:admin:bep20-deposits",
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (blocked) return blocked;

  try {
    const admin = await requireAnyAdminRole(["super_admin", "finance_admin"]);
    const body = await req.json();
    const parsed = adminActionSchema.parse(body);

    if (parsed.action === "scan_and_sweep") {
      const scanSummary = await scanActiveBep20Sessions();
      return NextResponse.json({ ok: true, scanSummary });
    }

    if (parsed.action === "settle_session") {
      const scanSummary = await scanActiveBep20Sessions(parsed.sessionId);
      return NextResponse.json({ ok: true, scanSummary });
    }

    if (parsed.action === "reclaim_bnb") {
      const reclaimResult = await reclaimBnbToMaster(parsed.sessionId, admin.userId);
      return NextResponse.json({ ok: true, reclaimResult });
    }

    if (parsed.action === "reclaim_all_bnb") {
      const bulkSummary = await reclaimAllUniqueAddressesBnbToMaster(admin.userId);
      return NextResponse.json({ ok: true, bulkSummary });
    }

    const sweepResult = await sweepSessionToMaster(parsed.sessionId);
    return NextResponse.json({ ok: true, sweepResult });
  } catch (err) {
    return handleApiError(err);
  }
}
