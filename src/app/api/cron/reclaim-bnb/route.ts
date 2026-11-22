import { NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { getCurrentSession } from "@/lib/auth/session";
import { reclaimAllUniqueAddressesBnbToMaster } from "@/lib/bep20-gateway/sweeper";
import { handleApiError } from "@/lib/security/http";

export const maxDuration = 60;

async function authorizeCronOrAdmin(req: NextRequest): Promise<{
  allowed: boolean;
  adminUserId?: string;
}> {
  const env = getEnv();
  const secret = env.CRON_SECRET || env.BLOCKCHAIN_WEBHOOK_SECRET;
  const authHeader = req.headers.get("authorization") ?? "";
  const cronHeader = req.headers.get("x-cron-secret") ?? "";

  if (secret && (authHeader === `Bearer ${secret}` || cronHeader === secret)) {
    return { allowed: true };
  }

  // Allow Vercel's native scheduled Cron trigger if CRON_SECRET is not configured
  if (!secret && req.headers.get("x-vercel-cron")) {
    return { allowed: true };
  }

  const session = await getCurrentSession();
  if (session && session.roles.includes("super_admin")) {
    return { allowed: true, adminUserId: session.userId };
  }

  return { allowed: false };
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeCronOrAdmin(req);
    if (!auth.allowed) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const summary = await reclaimAllUniqueAddressesBnbToMaster(auth.adminUserId);
    return NextResponse.json({
      ok: true,
      executedAtUtc: new Date().toISOString(),
      summary,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function GET(req: NextRequest) {
  return POST(req);
}
