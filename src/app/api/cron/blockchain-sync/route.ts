import { NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { getCurrentSession } from "@/lib/auth/session";
import { runGatewaySyncCycle } from "@/lib/gateway/listener";
import { scanActiveBep20Sessions } from "@/lib/bep20-gateway/listener";
import { processPendingBep20Withdrawals } from "@/lib/bep20-gateway/withdrawal-payout";
import { handleApiError } from "@/lib/security/http";

export const maxDuration = 60;

async function authorizeCronOrAdmin(req: NextRequest): Promise<boolean> {
  const env = getEnv();
  const secret = env.CRON_SECRET || env.BLOCKCHAIN_WEBHOOK_SECRET;
  const authHeader = req.headers.get("authorization") ?? "";
  const cronHeader = req.headers.get("x-cron-secret") ?? "";

  if (secret && (authHeader === `Bearer ${secret}` || cronHeader === secret)) {
    return true;
  }

  const session = await getCurrentSession();
  if (session && session.roles.includes("super_admin")) {
    return true;
  }
  return false;
}

export async function POST(req: NextRequest) {
  try {
    const allowed = await authorizeCronOrAdmin(req);
    if (!allowed) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const [telemetry, bep20AutoDeposit, bep20AutoWithdrawals] = await Promise.all([
      runGatewaySyncCycle(),
      scanActiveBep20Sessions(),
      processPendingBep20Withdrawals(),
    ]);
    return NextResponse.json({
      ok: true,
      telemetry,
      bep20AutoDeposit,
      bep20AutoWithdrawals,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function GET(req: NextRequest) {
  return POST(req);
}
