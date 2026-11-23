import crypto from "node:crypto";
import type { PoolClient } from "pg";
import { withSystemContext } from "@/lib/db/pool";
import { getEnv } from "@/lib/env";
import { add, d, gt, lt, toDbNumeric } from "@/lib/math/decimal";
import { recordAuditLog } from "@/lib/audit/logger";
import { sendWithdrawalOtpEmail } from "@/lib/notifications/email";
import { AppError } from "@/lib/security/http";
import { isAllowedWithdrawalAmount } from "@/lib/withdrawals/rules";
import {
  verifyBep20UsdtBeneficiaryAddress,
  type BscScanAddressVerificationResult,
} from "@/lib/bep20-gateway/address-verifier";

export const WITHDRAWAL_OTP_TTL_MINUTES = 10;
export const WITHDRAWAL_OTP_MAX_ATTEMPTS = 5;

function hashWithdrawalOtp(otpId: string, userId: string, otpCode: string): string {
  const secret = getEnv().SESSION_SECRET;
  return crypto
    .createHmac("sha256", secret)
    .update(`withdrawal-otp:${otpId}:${userId}:${otpCode.trim()}`)
    .digest("hex");
}

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  if (local.length <= 2) return `${local[0] ?? "*"}***@${domain}`;
  return `${local.slice(0, 2)}***${local.slice(-1)}@${domain}`;
}

export interface SavedBeneficiaryRecord {
  id: string;
  network: "BEP20";
  address: string;
  label: string;
  bscscanVerified: boolean;
  bscscanVerifiedAt: string | null;
  bscscanVerificationTier: string | null;
  bscscanProof: Record<string, unknown>;
}

/**
 * Verifies a destination address live on BSC / BscScan (must be a verified USDT BEP-20 / active BSC wallet)
 * and persists it as a saved Beneficiary in `public.wallet_addresses`.
 */
export async function saveVerifiedBeneficiaryAddress(
  input: {
    userId: string;
    address: string;
    label: string;
  },
  opts?: {
    skipBscScanCheck?: boolean;
    preVerified?: BscScanAddressVerificationResult;
  }
): Promise<{
  beneficiary: SavedBeneficiaryRecord;
  verification: BscScanAddressVerificationResult;
}> {
  const verification =
    opts?.preVerified ?? (await verifyBep20UsdtBeneficiaryAddress(input.address));

  if (!opts?.skipBscScanCheck && !verification.valid) {
    throw new AppError(verification.reason, 400, verification.code);
  }

  const normalizedAddr = verification.normalizedAddress ?? input.address.trim();
  const cleanLabel = input.label.trim() || "USDT BEP-20 Beneficiary";

  const saved = await withSystemContext(async (client) => {
    const res = await client.query<{
      id: string;
      address: string;
      label: string | null;
      bscscan_verified: boolean;
      bscscan_verified_at: string | null;
      bscscan_verification_tier: string | null;
      bscscan_proof: Record<string, unknown> | null;
    }>(
      `INSERT INTO public.wallet_addresses (
        user_id, currency, network, address, address_purpose,
        label, is_allowlisted, is_active, verified_via_2fa, cooling_off_until,
        bscscan_verified, bscscan_verified_at, bscscan_verification_tier, bscscan_proof
      ) VALUES (
        $1, 'USDT', 'BEP20', $2, 'withdrawal_allowlist',
        $3, TRUE, TRUE, TRUE, NULL,
        TRUE, NOW(), $4, $5::jsonb
      )
      ON CONFLICT (user_id, network, address, address_purpose) DO UPDATE
      SET label = CASE WHEN LENGTH(TRIM(EXCLUDED.label)) > 0 THEN EXCLUDED.label ELSE public.wallet_addresses.label END,
          is_allowlisted = TRUE,
          is_active = TRUE,
          verified_via_2fa = TRUE,
          cooling_off_until = NULL,
          bscscan_verified = TRUE,
          bscscan_verified_at = NOW(),
          bscscan_verification_tier = EXCLUDED.bscscan_verification_tier,
          bscscan_proof = EXCLUDED.bscscan_proof
      RETURNING id, address, label, bscscan_verified, bscscan_verified_at::text,
                bscscan_verification_tier, bscscan_proof`,
      [
        input.userId,
        normalizedAddr,
        cleanLabel,
        verification.tier,
        JSON.stringify({
          usdtBalance: verification.usdtBalance,
          bnbBalance: verification.bnbBalance,
          txCount: verification.txCount,
          hasUsdtHistory: verification.hasUsdtHistory,
          isContract: verification.isContract,
          bscScanUrl: verification.bscScanUrl,
          checkedAt: verification.checkedAt,
        }),
      ]
    );

    const row = res.rows[0]!;
    await recordAuditLog(client, {
      actorUserId: input.userId,
      actorRole: "user",
      eventType: "withdrawal.beneficiary_verified_saved",
      resourceType: "wallet_address",
      resourceId: row.id,
      details: {
        address: normalizedAddr,
        label: row.label,
        tier: verification.tier,
        usdtBalance: verification.usdtBalance,
        bnbBalance: verification.bnbBalance,
        txCount: verification.txCount,
      },
    });

    return row;
  });

  return {
    beneficiary: {
      id: saved.id,
      network: "BEP20",
      address: saved.address,
      label: saved.label ?? cleanLabel,
      bscscanVerified: Boolean(saved.bscscan_verified),
      bscscanVerifiedAt: saved.bscscan_verified_at,
      bscscanVerificationTier: saved.bscscan_verification_tier,
      bscscanProof: saved.bscscan_proof ?? {},
    },
    verification,
  };
}

export async function removeSavedBeneficiaryAddress(userId: string, addressId: string) {
  return withSystemContext(async (client) => {
    const res = await client.query<{ id: string; address: string }>(
      `UPDATE public.wallet_addresses
       SET is_active = FALSE, is_allowlisted = FALSE
       WHERE id = $1 AND user_id = $2 AND address_purpose = 'withdrawal_allowlist'
       RETURNING id, address`,
      [addressId, userId]
    );
    if (!res.rowCount) {
      throw new AppError("Saved beneficiary not found.", 404, "BENEFICIARY_NOT_FOUND");
    }
    await recordAuditLog(client, {
      actorUserId: userId,
      actorRole: "user",
      eventType: "withdrawal.beneficiary_removed",
      resourceType: "wallet_address",
      resourceId: addressId,
      details: { address: res.rows[0]!.address },
    });
    return { removed: true, id: addressId };
  });
}

/**
 * Step 1 of automated BEP-20 withdrawal:
 *  1. Validates user eligibility, balance, round-step amount, daily limit, sanctions.
 *  2. Verifies destination address live on BSC / BscScan (blocks if NOT USDT BEP-20!).
 *  3. Saves/updates destination address as a Verified Beneficiary.
 *  4. Generates a cryptographically random 6-digit OTP, stores its HMAC hash, and emails it.
 */
export async function requestWithdrawalEmailOtp(
  input: {
    userId: string;
    sourceWallet: "roi" | "referral";
    amount: string;
    destinationAddress: string;
    beneficiaryLabel?: string;
  },
  opts?: {
    skipBscScanCheck?: boolean;
    preVerified?: BscScanAddressVerificationResult;
  }
) {
  if (input.sourceWallet !== "roi" && input.sourceWallet !== "referral") {
    throw new AppError(
      "Deposits are non-refundable. Only profits in your ROI Wallet or Referral Wallet can be withdrawn.",
      400,
      "PRINCIPAL_NOT_WITHDRAWABLE"
    );
  }

  const amount = d(input.amount);
  if (lt(amount, "10.00")) {
    throw new AppError("Minimum withdrawal is 10.00 USDT.", 400, "BELOW_MIN_WITHDRAWAL");
  }
  if (!isAllowedWithdrawalAmount(amount.toString())) {
    throw new AppError(
      "Withdrawals must be in allowed steps: 10, 20 … 90, 100, 200 … 900, 1000, 2000 … 9000, 10000 and so on.",
      400,
      "INVALID_WITHDRAWAL_STEP"
    );
  }

  // Mandatory live BscScan verification BEFORE saving beneficiary or emailing OTP
  const verification =
    opts?.preVerified ?? (await verifyBep20UsdtBeneficiaryAddress(input.destinationAddress));
  if (!opts?.skipBscScanCheck && !verification.valid) {
    throw new AppError(verification.reason, 400, verification.code);
  }
  const destAddr = verification.normalizedAddress ?? input.destinationAddress.trim();

  // Save verified beneficiary immediately
  const { beneficiary } = await saveVerifiedBeneficiaryAddress(
    {
      userId: input.userId,
      address: destAddr,
      label: input.beneficiaryLabel?.trim() || "USDT BEP-20 Beneficiary",
    },
    { skipBscScanCheck: true, preVerified: verification }
  );

  // Check user eligibility, balance, daily limit, sanctions, and create OTP record
  const otpPayload = await withSystemContext(async (client) => {
    const userRes = await client.query<{
      email: string;
      full_name: string | null;
      status: string;
      jurisdiction_status: string;
      withdrawal_cooling_off_until: Date | null;
    }>(
      `SELECT u.email, p.full_name, u.status, p.jurisdiction_status, p.withdrawal_cooling_off_until
       FROM public.users u
       JOIN public.user_profiles p ON p.user_id = u.id
       WHERE u.id = $1`,
      [input.userId]
    );
    const u = userRes.rows[0];
    if (!u) throw new AppError("User not found.", 404, "USER_NOT_FOUND");
    if (u.status === "suspended" || u.status === "locked" || u.status === "closed") {
      throw new AppError(
        "Account is restricted and cannot request withdrawals.",
        403,
        "ACCOUNT_INACTIVE"
      );
    }
    if (u.jurisdiction_status !== "allowed") {
      throw new AppError(
        "Withdrawals blocked under jurisdictional policy.",
        403,
        "JURISDICTION_RESTRICTED"
      );
    }
    if (u.withdrawal_cooling_off_until && new Date(u.withdrawal_cooling_off_until) > new Date()) {
      throw new AppError(
        "Account is in a mandatory security cooling-off period.",
        403,
        "COOLING_OFF_ACTIVE"
      );
    }

    // Check wallet balance
    const balRes = await client.query<{ roi_balance: string; referral_balance: string }>(
      `SELECT roi_balance::text, referral_balance::text
       FROM public.wallets WHERE user_id = $1 AND currency = 'USDT'`,
      [input.userId]
    );
    const w = balRes.rows[0] ?? { roi_balance: "0", referral_balance: "0" };
    const sourceBal = d(input.sourceWallet === "roi" ? w.roi_balance : w.referral_balance);
    if (lt(sourceBal, amount)) {
      throw new AppError(
        `Insufficient balance in ${input.sourceWallet === "roi" ? "ROI" : "Referral"} Wallet (${sourceBal.toFixed(2)} USDT available).`,
        400,
        "INSUFFICIENT_BALANCE"
      );
    }

    // Settings: daily limit & sanctions
    const settingsRes = await client.query<{
      setting_key: string;
      setting_value: Record<string, unknown>;
    }>(
      `SELECT setting_key, setting_value FROM public.platform_settings
       WHERE setting_key IN ('withdrawals.limits', 'compliance.jurisdictions')`
    );
    const limitsCfg = (settingsRes.rows.find((r) => r.setting_key === "withdrawals.limits")
      ?.setting_value ?? {}) as { dailyLimitUsdt?: string };
    const compCfg = (settingsRes.rows.find((r) => r.setting_key === "compliance.jurisdictions")
      ?.setting_value ?? {}) as { sanctionedAddresses?: string[] };

    const sanctioned = (compCfg.sanctionedAddresses ?? []).map((a) => a.toLowerCase());
    if (sanctioned.includes(destAddr.toLowerCase())) {
      throw new AppError(
        "Destination address failed sanctions screening.",
        403,
        "SANCTIONS_BLOCKED"
      );
    }

    const dailyLimit = limitsCfg.dailyLimitUsdt ?? "25000.00";
    const dailySumRes = await client.query<{ used: string }>(
      `SELECT COALESCE(SUM(amount), 0)::text AS used
       FROM public.crypto_withdrawals
       WHERE user_id = $1
         AND created_at > NOW() - INTERVAL '24 hours'
         AND status NOT IN ('Rejected', 'Failed')`,
      [input.userId]
    );
    if (gt(add(dailySumRes.rows[0]?.used ?? "0", amount), dailyLimit)) {
      throw new AppError(
        `Request exceeds 24-hour withdrawal limit of ${dailyLimit} USDT.`,
        400,
        "DAILY_LIMIT_EXCEEDED"
      );
    }

    // Invalidate prior unconsumed OTPs for this user
    await client.query(
      `UPDATE public.withdrawal_otps
       SET consumed_at = NOW()
       WHERE user_id = $1 AND consumed_at IS NULL`,
      [input.userId]
    );

    const otpId = crypto.randomUUID();
    const otpCode = String(crypto.randomInt(100_000, 1_000_000));
    const otpHash = hashWithdrawalOtp(otpId, input.userId, otpCode);

    const ins = await client.query<{ id: string; expires_at: string }>(
      `INSERT INTO public.withdrawal_otps (
        id, user_id, source_wallet, amount, destination_address, beneficiary_label,
        otp_hash, max_attempts, expires_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, NOW() + make_interval(mins => $9)
      )
      RETURNING id, expires_at::text`,
      [
        otpId,
        input.userId,
        input.sourceWallet,
        toDbNumeric(amount, 18),
        destAddr,
        beneficiary.label,
        otpHash,
        WITHDRAWAL_OTP_MAX_ATTEMPTS,
        WITHDRAWAL_OTP_TTL_MINUTES,
      ]
    );

    await recordAuditLog(client, {
      actorUserId: input.userId,
      actorRole: "user",
      eventType: "withdrawal.otp_requested",
      resourceType: "withdrawal_otp",
      resourceId: otpId,
      details: {
        sourceWallet: input.sourceWallet,
        amount: amount.toString(),
        destinationAddress: destAddr,
      },
    });

    return {
      otpId: ins.rows[0]!.id,
      expiresAt: new Date(ins.rows[0]!.expires_at).toISOString(),
      otpCode,
      email: u.email,
      fullName: u.full_name || u.email.split("@")[0] || "Client",
    };
  });

  const emailStatus = await sendWithdrawalOtpEmail({
    to: otpPayload.email,
    fullName: otpPayload.fullName,
    otpCode: otpPayload.otpCode,
    amountUsdt: amount.toFixed(2),
    sourceWalletLabel:
      input.sourceWallet === "roi"
        ? "ROI Wallet (Trading Profits)"
        : "Referral Wallet (Team Rewards)",
    destinationAddress: destAddr,
    beneficiaryLabel: beneficiary.label,
    bscScanUrl: verification.bscScanUrl || `https://bscscan.com/address/${destAddr}`,
    expiresMinutes: WITHDRAWAL_OTP_TTL_MINUTES,
  });

  const env = getEnv();
  if (emailStatus === "failed") {
    throw new AppError(
      "Failed to deliver the verification OTP to your email address. Please try again shortly or contact support.",
      502,
      "OTP_EMAIL_DELIVERY_FAILED"
    );
  }
  if (emailStatus === "skipped" && env.NODE_ENV === "production") {
    throw new AppError(
      "Transactional email provider (RESEND_API_KEY / SMTP) is not configured for sending withdrawal OTPs.",
      503,
      "EMAIL_PROVIDER_UNCONFIGURED"
    );
  }

  return {
    otpId: otpPayload.otpId,
    maskedEmail: maskEmail(otpPayload.email),
    expiresAt: otpPayload.expiresAt,
    expiresInSeconds: WITHDRAWAL_OTP_TTL_MINUTES * 60,
    emailStatus,
    beneficiary,
    verification,
    // Only surfaced in non-production local/test runs when email transport is skipped
    ...(env.NODE_ENV !== "production" && emailStatus === "skipped"
      ? { devOtpCode: otpPayload.otpCode }
      : {}),
  };
}

/**
 * Atomically verifies and consumes a single-use withdrawal Email OTP inside the withdrawal transaction.
 */
export async function verifyAndConsumeWithdrawalOtp(
  client: PoolClient,
  input: {
    userId: string;
    otpId: string;
    otpCode: string;
    sourceWallet: "roi" | "referral";
    amount: string;
    destinationAddress: string;
  }
): Promise<void> {
  const cleanCode = input.otpCode.trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    throw new AppError("Enter a valid 6-digit email OTP code.", 400, "INVALID_OTP_FORMAT");
  }

  const res = await client.query<{
    id: string;
    user_id: string;
    source_wallet: string;
    amount: string;
    destination_address: string;
    otp_hash: string;
    attempts: number;
    max_attempts: number;
    expires_at: string;
    consumed_at: string | null;
  }>(
    `SELECT id, user_id, source_wallet, amount::text, destination_address,
            otp_hash, attempts, max_attempts, expires_at::text, consumed_at::text
     FROM public.withdrawal_otps
     WHERE id = $1 AND user_id = $2
     FOR UPDATE`,
    [input.otpId, input.userId]
  );

  const row = res.rows[0];
  if (!row) {
    throw new AppError(
      "Withdrawal OTP session not found. Please request a new verification code.",
      400,
      "OTP_NOT_FOUND"
    );
  }
  if (row.consumed_at) {
    throw new AppError(
      "This verification code has already been used. Please request a new OTP.",
      400,
      "OTP_ALREADY_USED"
    );
  }
  if (new Date(row.expires_at) <= new Date()) {
    throw new AppError(
      "Your email OTP has expired. Please request a new verification code.",
      400,
      "OTP_EXPIRED"
    );
  }
  if (row.attempts >= row.max_attempts) {
    throw new AppError(
      "Maximum OTP attempts reached. Please request a fresh verification code.",
      429,
      "OTP_MAX_ATTEMPTS"
    );
  }

  // Strict parameter binding check (prevents swapping amount/address after OTP issuance)
  if (
    row.source_wallet !== input.sourceWallet ||
    !d(row.amount).eq(d(input.amount)) ||
    row.destination_address.toLowerCase() !== input.destinationAddress.trim().toLowerCase()
  ) {
    throw new AppError(
      "Withdrawal details changed after OTP was sent. Please request a new OTP for the updated details.",
      400,
      "OTP_DETAILS_MISMATCH"
    );
  }

  const expectedHash = hashWithdrawalOtp(row.id, input.userId, cleanCode);
  const a = Buffer.from(row.otp_hash, "hex");
  const b = Buffer.from(expectedHash, "hex");
  const matched = a.length === b.length && crypto.timingSafeEqual(a, b);

  if (!matched) {
    await client.query(
      `UPDATE public.withdrawal_otps SET attempts = attempts + 1 WHERE id = $1`,
      [row.id]
    );
    const remaining = Math.max(0, row.max_attempts - (row.attempts + 1));
    throw new AppError(
      remaining > 0
        ? `Incorrect email OTP code. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`
        : "Incorrect email OTP code. Maximum attempts reached — please request a new OTP.",
      400,
      "INVALID_OTP"
    );
  }

  await client.query(
    `UPDATE public.withdrawal_otps SET consumed_at = NOW(), attempts = attempts + 1 WHERE id = $1`,
    [row.id]
  );
}
