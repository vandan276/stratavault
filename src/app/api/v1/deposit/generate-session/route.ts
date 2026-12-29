import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import {
  AppError,
  enforceApiSecurity,
  getClientIp,
  getUserAgent,
  handleApiError,
} from "@/lib/security/http";
import {
  generateBep20DepositSession,
  getLatestActiveUserSession,
} from "@/lib/bep20-gateway/sessions";
import {
  BSC_MAINNET_CHAIN_ID,
  BSC_REQUIRED_CONFIRMATIONS,
  getMasterSweepWalletAddress,
  getUsdtContractAddress,
} from "@/lib/bep20-gateway/config";
import { getEnv } from "@/lib/env";

const generateSessionSchema = z.object({
  expectedAmount: z
    .union([z.string(), z.number()])
    .optional()
    .nullable(),
});

function isMissingTableError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  const msg = err instanceof Error ? err.message : "";
  return code === "42P01" || msg.includes("deposit_sessions");
}

export async function GET() {
  try {
    const session = await requireSession();
    const env = getEnv();
    let activeSession = null;
    let migrationPending = false;
    try {
      activeSession = await getLatestActiveUserSession(session.userId);
    } catch (err) {
      if (isMissingTableError(err)) {
        migrationPending = true;
      } else {
        throw err;
      }
    }
    return NextResponse.json({
      activeSession,
      gateway: {
        network: "BEP20",
        chainId: BSC_MAINNET_CHAIN_ID,
        usdtContract: getUsdtContractAddress(),
        requiredConfirmations: env.BSC_REQUIRED_CONFIRMATIONS || BSC_REQUIRED_CONFIRMATIONS,
        sessionDurationMinutes: env.BEP20_DEPOSIT_SESSION_MINUTES || 10,
        migrationPending,
        hdConfigured: Boolean(env.HD_WALLET_MNEMONIC?.trim() || env.HD_XPUB_BEP20?.trim()),
        autoSweepConfigured: Boolean(
          env.HD_WALLET_MNEMONIC?.trim() &&
            env.HOT_GAS_WALLET_PRIVATE_KEY?.trim() &&
            getMasterSweepWalletAddress()
        ),
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, {
    rateLimitKey: "v1:bep20:generate-session",
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (blocked) return blocked;

  try {
    const session = await requireSession();
    const rawBody = await req.json().catch(() => ({}));
    const parsed = generateSessionSchema.parse(rawBody);

    let depositSession;
    try {
      depositSession = await generateBep20DepositSession(
        session.userId,
        parsed.expectedAmount,
        {
          ipAddress: getClientIp(req),
          userAgent: getUserAgent(req),
        }
      );
    } catch (err) {
      if (isMissingTableError(err)) {
        throw new AppError(
          "Database migration 0012_bep20_auto_deposit_sweep.sql has not been applied to production yet. Run it in the Supabase SQL Editor to activate 10-minute auto-deposit sessions.",
          503,
          "MIGRATION_PENDING"
        );
      }
      throw err;
    }

    return NextResponse.json({ session: depositSession }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
