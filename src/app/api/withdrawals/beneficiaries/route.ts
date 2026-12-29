import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { AppError, enforceApiSecurity, handleApiError } from "@/lib/security/http";
import {
  removeSavedBeneficiaryAddress,
  saveVerifiedBeneficiaryAddress,
} from "@/lib/withdrawals/otp";
import { ensureWithdrawalMigration0015 } from "@/lib/withdrawals/ensure-migration";

export const maxDuration = 30;

const saveBeneficiarySchema = z.object({
  address: z.string().trim().min(10).max(128),
  label: z.string().trim().min(2, "Beneficiary name must be at least 2 characters.").max(60),
});

function isMigrationMissingError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  const msg = err instanceof Error ? err.message : "";
  return code === "42703" || code === "42P01" || msg.includes("bscscan_verified");
}

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, {
    rateLimitKey: "withdrawals:beneficiaries:post",
    maxRequests: 15,
    windowMs: 60_000,
  });
  if (blocked) return blocked;

  try {
    const session = await requireSession();
    await ensureWithdrawalMigration0015();
    const body = await req.json();
    const parsed = saveBeneficiarySchema.parse(body);

    try {
      const result = await saveVerifiedBeneficiaryAddress({
        userId: session.userId,
        address: parsed.address,
        label: parsed.label,
      });
      return NextResponse.json(result, { status: 201 });
    } catch (err) {
      if (isMigrationMissingError(err)) {
        throw new AppError(
          "Database migration 0015_bep20_auto_withdrawal_and_otp.sql has not been applied yet. Run it in the Supabase SQL Editor.",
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

export async function DELETE(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, {
    rateLimitKey: "withdrawals:beneficiaries:delete",
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (blocked) return blocked;

  try {
    const session = await requireSession();
    const id = req.nextUrl.searchParams.get("id")?.trim();
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
      throw new AppError("Valid beneficiary ID is required.", 400, "INVALID_BENEFICIARY_ID");
    }
    const res = await removeSavedBeneficiaryAddress(session.userId, id);
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
