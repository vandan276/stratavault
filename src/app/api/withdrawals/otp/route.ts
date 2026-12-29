import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { AppError, enforceApiSecurity, handleApiError } from "@/lib/security/http";
import { requestWithdrawalEmailOtp } from "@/lib/withdrawals/otp";
import { ensureWithdrawalMigration0015 } from "@/lib/withdrawals/ensure-migration";

export const maxDuration = 30;

const requestOtpSchema = z.object({
  sourceWallet: z.enum(["roi", "referral"]),
  amount: z.string().trim().regex(/^\d+(\.\d+)?$/, "Enter a valid USDT amount."),
  destinationAddress: z.string().trim().min(10).max(128),
  beneficiaryLabel: z.string().trim().max(60).optional(),
});

function isMigrationMissingError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  const msg = err instanceof Error ? err.message : "";
  return (
    code === "42P01" ||
    code === "42703" ||
    msg.includes("withdrawal_otps") ||
    msg.includes("bscscan_verified")
  );
}

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, {
    rateLimitKey: "withdrawals:otp:request",
    maxRequests: 8,
    windowMs: 60_000,
  });
  if (blocked) return blocked;

  try {
    const session = await requireSession();
    await ensureWithdrawalMigration0015();
    const body = await req.json();
    const parsed = requestOtpSchema.parse(body);

    try {
      const result = await requestWithdrawalEmailOtp({
        userId: session.userId,
        sourceWallet: parsed.sourceWallet,
        amount: parsed.amount,
        destinationAddress: parsed.destinationAddress,
        beneficiaryLabel: parsed.beneficiaryLabel,
      });
      return NextResponse.json(result, { status: 201 });
    } catch (err) {
      if (isMigrationMissingError(err)) {
        throw new AppError(
          "Database migration 0015_bep20_auto_withdrawal_and_otp.sql has not been applied yet. Run it in the Supabase SQL Editor to enable Email OTP & automated 2-hop BEP-20 withdrawals.",
          503,
          "MIGRATION_PENDING"
        );
      }
      throw err;
    }
  } catch (err) {
    return handleApiError(err);
  }
}
