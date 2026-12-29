import crypto from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { withSystemContext } from "@/lib/db/pool";
import { getEnv } from "@/lib/env";
import { registerSchema } from "@/lib/auth/service";
import { recordAuditLog } from "@/lib/audit/logger";
import { sendRegistrationOtpEmail } from "@/lib/notifications/email";
import { AppError } from "@/lib/security/http";

export const REGISTRATION_OTP_TTL_MINUTES = 10;
export const REGISTRATION_OTP_MAX_ATTEMPTS = 5;
export const REGISTRATION_OTP_RESEND_COOLDOWN_SECONDS = 45;

let tableEnsured = false;

async function ensureRegistrationOtpTable(client: PoolClient): Promise<void> {
  if (tableEnsured) return;
  await client.query(`
    CREATE TABLE IF NOT EXISTS public.registration_otp_challenges (
      id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email        TEXT NOT NULL,
      otp_hash     TEXT NOT NULL,
      attempts     INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      expires_at   TIMESTAMPTZ NOT NULL,
      consumed_at  TIMESTAMPTZ,
      ip_address   INET,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_reg_otp_email_created
      ON public.registration_otp_challenges (LOWER(email), created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_reg_otp_ip_created
      ON public.registration_otp_challenges (ip_address, created_at DESC);
  `);
  tableEnsured = true;
}

function hashRegistrationOtp(challengeId: string, email: string, otpCode: string): string {
  const secret = getEnv().SESSION_SECRET;
  return crypto
    .createHmac("sha256", secret)
    .update(`registration-otp:${challengeId}:${email.toLowerCase()}:${otpCode.trim()}`)
    .digest("hex");
}

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  if (local.length <= 2) return `${local[0] ?? "*"}***@${domain}`;
  return `${local.slice(0, 2)}***${local.slice(-1)}@${domain}`;
}

export const verifyRegistrationOtpSchema = z.object({
  otpChallengeId: z.string().uuid("Please request a verification code first."),
  otpCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Please enter the 6-digit verification code sent to your email."),
});

export async function requestRegistrationOtp(
  rawInput: unknown,
  meta: { ipAddress?: string; userAgent?: string }
) {
  const input = registerSchema.parse(rawInput);
  const email = input.email.toLowerCase();
  const env = getEnv();

  const otpCode = String(crypto.randomInt(100000, 1000000));
  const challengeId = crypto.randomUUID();
  const otpHash = hashRegistrationOtp(challengeId, email, otpCode);

  await withSystemContext(async (client) => {
    await ensureRegistrationOtpTable(client);

    // 1. DB-backed IP and per-email OTP throttle (survives serverless cold starts)
    if (env.NODE_ENV !== "test") {
      if (meta.ipAddress && meta.ipAddress !== "127.0.0.1" && meta.ipAddress !== "::1") {
        const ipOtpRes = await client.query<{ cnt: string }>(
          `SELECT COUNT(*)::text AS cnt
           FROM public.registration_otp_challenges
           WHERE ip_address = $1::inet
             AND created_at > NOW() - INTERVAL '15 minutes'`,
          [meta.ipAddress]
        );
        if (Number(ipOtpRes.rows[0]?.cnt ?? 0) >= 6) {
          throw new AppError(
            "Too many verification code requests from this network. Please wait 15 minutes and try again.",
            429,
            "OTP_RATE_LIMITED"
          );
        }
      }

      const emailOtpRes = await client.query<{ cnt: string; latest_age_sec: string | null }>(
        `SELECT
           COUNT(*)::text AS cnt,
           EXTRACT(EPOCH FROM (NOW() - MAX(created_at)))::text AS latest_age_sec
         FROM public.registration_otp_challenges
         WHERE LOWER(email) = $1
           AND created_at > NOW() - INTERVAL '15 minutes'`,
        [email]
      );
      const emailCount = Number(emailOtpRes.rows[0]?.cnt ?? 0);
      const latestAgeSec = emailOtpRes.rows[0]?.latest_age_sec
        ? Number(emailOtpRes.rows[0].latest_age_sec)
        : null;
      if (latestAgeSec !== null && latestAgeSec < REGISTRATION_OTP_RESEND_COOLDOWN_SECONDS) {
        const waitSec = Math.ceil(REGISTRATION_OTP_RESEND_COOLDOWN_SECONDS - latestAgeSec);
        throw new AppError(
          `Please wait ${waitSec} seconds before requesting another verification code.`,
          429,
          "OTP_COOLDOWN"
        );
      }
      if (emailCount >= 4) {
        throw new AppError(
          "Too many verification codes requested for this email. Please wait 15 minutes.",
          429,
          "OTP_RATE_LIMITED"
        );
      }
    }

    // 2. Jurisdiction restriction check
    const settingRes = await client.query<{ setting_value: { restrictedCountries?: string[] } }>(
      `SELECT setting_value FROM public.platform_settings WHERE setting_key = 'compliance.jurisdictions'`
    );
    const restricted = settingRes.rows[0]?.setting_value?.restrictedCountries ?? [
      "KP",
      "IR",
      "SY",
      "CU",
      "RU",
    ];
    if (restricted.includes(input.country)) {
      throw new AppError(
        `Registration from jurisdiction ${input.country} is currently restricted under regulatory compliance policy.`,
        403,
        "RESTRICTED_JURISDICTION"
      );
    }

    // 3. Duplicate email check
    const existing = await client.query(`SELECT id FROM public.users WHERE LOWER(email) = $1`, [
      email,
    ]);
    if (existing.rowCount && existing.rowCount > 0) {
      throw new AppError("An account with this email already exists.", 409, "EMAIL_EXISTS");
    }

    // 4. Referral code validation
    const refCodeNormalized = input.referralCode.trim().toUpperCase();
    const refRes = await client.query<{ id: string }>(
      `SELECT id FROM public.referral_codes WHERE code = $1 AND is_active = TRUE`,
      [refCodeNormalized]
    );
    if (!refRes.rows[0]) {
      throw new AppError(
        "The provided referral code is invalid or inactive.",
        400,
        "INVALID_REFERRAL_CODE"
      );
    }

    // 5. Invalidate any prior unused registration OTP challenges for this email
    await client.query(
      `UPDATE public.registration_otp_challenges
       SET consumed_at = NOW()
       WHERE LOWER(email) = $1 AND consumed_at IS NULL`,
      [email]
    );

    // 6. Store hashed OTP challenge
    await client.query(
      `INSERT INTO public.registration_otp_challenges (
        id, email, otp_hash, attempts, max_attempts, expires_at, ip_address
      ) VALUES (
        $1, $2, $3, 0, $4, NOW() + ($5 || ' minutes')::interval, $6::inet
      )`,
      [
        challengeId,
        email,
        otpHash,
        REGISTRATION_OTP_MAX_ATTEMPTS,
        String(REGISTRATION_OTP_TTL_MINUTES),
        meta.ipAddress ?? null,
      ]
    );

    await recordAuditLog(client, {
      actorRole: "anon",
      eventType: "auth.registration_otp_requested",
      resourceType: "registration_otp",
      resourceId: challengeId,
      details: { maskedEmail: maskEmail(email), country: input.country },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  });

  // 7. Send OTP email outside the DB transaction
  const deliveryStatus =
    env.NODE_ENV === "test"
      ? "skipped"
      : await sendRegistrationOtpEmail({
          to: email,
          fullName: input.fullName,
          otpCode,
          expiresInMinutes: REGISTRATION_OTP_TTL_MINUTES,
        });

  if (env.NODE_ENV === "production" && deliveryStatus !== "sent") {
    // Invalidate challenge if email failed to send in production
    await withSystemContext(async (client) => {
      await client.query(
        `UPDATE public.registration_otp_challenges SET consumed_at = NOW() WHERE id = $1`,
        [challengeId]
      );
    }).catch(() => undefined);

    throw new AppError(
      "Unable to send the verification code to your email right now. Please check your email address and try again.",
      502,
      "OTP_EMAIL_DELIVERY_FAILED"
    );
  }

  return {
    otpChallengeId: challengeId,
    maskedEmail: maskEmail(email),
    expiresInMinutes: REGISTRATION_OTP_TTL_MINUTES,
    resendCooldownSeconds: REGISTRATION_OTP_RESEND_COOLDOWN_SECONDS,
    emailDeliveryStatus: deliveryStatus,
    ...(env.NODE_ENV !== "production" ? { devOtpCode: otpCode } : {}),
  };
}

export async function verifyAndConsumeRegistrationOtp(input: {
  otpChallengeId: string;
  email: string;
  otpCode: string;
}): Promise<void> {
  const email = input.email.trim().toLowerCase();
  const otpCode = input.otpCode.trim();

  await withSystemContext(async (client) => {
    await ensureRegistrationOtpTable(client);

    const res = await client.query<{
      id: string;
      email: string;
      otp_hash: string;
      attempts: number;
      max_attempts: number;
      expires_at: string;
      consumed_at: string | null;
    }>(
      `SELECT id, email, otp_hash, attempts, max_attempts, expires_at::text, consumed_at::text
       FROM public.registration_otp_challenges
       WHERE id = $1
       FOR UPDATE`,
      [input.otpChallengeId]
    );

    const row = res.rows[0];
    if (!row || row.email.toLowerCase() !== email) {
      throw new AppError(
        "Invalid or expired verification session. Please request a new email code.",
        400,
        "INVALID_OTP_SESSION"
      );
    }

    if (row.consumed_at) {
      throw new AppError(
        "This verification code has already been used or superseded. Please request a new code.",
        400,
        "OTP_ALREADY_USED"
      );
    }

    if (new Date(row.expires_at).getTime() <= Date.now()) {
      await client.query(
        `UPDATE public.registration_otp_challenges SET consumed_at = NOW() WHERE id = $1`,
        [row.id]
      );
      throw new AppError(
        "Your verification code has expired. Please request a new 6-digit code.",
        400,
        "OTP_EXPIRED"
      );
    }

    if (row.attempts >= row.max_attempts) {
      throw new AppError(
        "Maximum verification attempts exceeded. Please request a new code.",
        429,
        "OTP_MAX_ATTEMPTS"
      );
    }

    const expectedHex = row.otp_hash;
    const providedHex = hashRegistrationOtp(row.id, email, otpCode);
    const match =
      expectedHex.length === providedHex.length &&
      crypto.timingSafeEqual(Buffer.from(expectedHex, "hex"), Buffer.from(providedHex, "hex"));

    if (!match) {
      const nextAttempts = row.attempts + 1;
      await client.query(
        `UPDATE public.registration_otp_challenges SET attempts = $1 WHERE id = $2`,
        [nextAttempts, row.id]
      );
      const remaining = Math.max(0, row.max_attempts - nextAttempts);
      throw new AppError(
        remaining > 0
          ? `Incorrect verification code. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`
          : "Incorrect verification code. Maximum attempts reached — please request a new code.",
        400,
        "INVALID_OTP_CODE"
      );
    }

    await client.query(
      `UPDATE public.registration_otp_challenges SET consumed_at = NOW() WHERE id = $1`,
      [row.id]
    );
  });
}
