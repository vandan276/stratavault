import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import {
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

export async function GET() {
  try {
    const session = await requireSession();
    const env = getEnv();
    const activeSession = await getLatestActiveUserSession(session.userId);
    return NextResponse.json({
      activeSession,
      gateway: {
        network: "BEP20",
        chainId: BSC_MAINNET_CHAIN_ID,
        usdtContract: getUsdtContractAddress(),
        requiredConfirmations: env.BSC_REQUIRED_CONFIRMATIONS || BSC_REQUIRED_CONFIRMATIONS,
        sessionDurationMinutes: env.BEP20_DEPOSIT_SESSION_MINUTES || 10,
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
  const blocked = enforceApiSecurity(req, {
    rateLimitKey: "v1:bep20:generate-session",
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (blocked) return blocked;

  try {
    const session = await requireSession();
    const rawBody = await req.json().catch(() => ({}));
    const parsed = generateSessionSchema.parse(rawBody);

    const depositSession = await generateBep20DepositSession(
      session.userId,
      parsed.expectedAmount,
      {
        ipAddress: getClientIp(req),
        userAgent: getUserAgent(req),
      }
    );

    return NextResponse.json({ session: depositSession }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
