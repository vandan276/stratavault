import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { hmacVerify } from "@/lib/auth/crypto";
import { verifyAndProgressDeposit } from "@/lib/deposits/service";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

const webhookSchema = z.object({
  depositId: z.string().uuid(),
  txHash: z.string().trim().min(20).max(128),
});

/**
 * Signed blockchain webhook receiver.
 * Verifies HMAC-SHA256 signature and NEVER trusts webhook amounts blindly —
 * always triggers independent on-chain RPC verification.
 */
export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, {
    rateLimitKey: "webhook:blockchain",
    maxRequests: 120,
    skipCsrf: true,
  });
  if (blocked) return blocked;

  try {
    const env = getEnv();
    if (!env.BLOCKCHAIN_WEBHOOK_SECRET) {
      return NextResponse.json(
        { error: "Webhook secret is not configured.", code: "WEBHOOK_UNCONFIGURED" },
        { status: 503 }
      );
    }

    const sig = req.headers.get("x-webhook-signature");
    const rawBody = await req.text();
    if (!sig || !hmacVerify(rawBody, sig, env.BLOCKCHAIN_WEBHOOK_SECRET)) {
      return NextResponse.json(
        { error: "Invalid webhook signature.", code: "INVALID_SIGNATURE" },
        { status: 401 }
      );
    }

    const parsed = webhookSchema.parse(JSON.parse(rawBody));
    const result = await verifyAndProgressDeposit({
      depositId: parsed.depositId,
      txHash: parsed.txHash,
    });

    return NextResponse.json({ verified: true, result });
  } catch (err) {
    return handleApiError(err);
  }
}
