import crypto from "node:crypto";
import { z } from "zod";
import type { PoolClient } from "pg";
import { withSystemContext, withUserContext } from "@/lib/db/pool";
import { getEnv } from "@/lib/env";
import {
  decryptSensitive,
  encryptSensitive,
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from "@/lib/auth/crypto";
import { generateTotpEnrollment, verifyTotpCode } from "@/lib/auth/totp";
import { createSessionRecord } from "@/lib/auth/session";
import { recordAuditLog } from "@/lib/audit/logger";
import { sendWelcomeCredentialsEmail } from "@/lib/notifications/email";
import { dispatchNotification } from "@/lib/notifications/service";
import {
  maintainClosureOnRegistration,
  recalculateUserMatchingQualification,
} from "@/lib/referrals/matching";
import { AppError } from "@/lib/security/http";

const SUSPICIOUS_FAILED_ATTEMPTS = 5;

const baseRegisterObject = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254),
  phoneNumber: z.string().trim().min(6).max(30),
  country: z.string().trim().length(2).transform((c) => c.toUpperCase()),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters.")
    .max(128)
    .regex(/[A-Z]/, "Password must include an uppercase letter.")
    .regex(/[a-z]/, "Password must include a lowercase letter.")
    .regex(/[0-9]/, "Password must include a digit."),
  confirmPassword: z.string(),
});

export const registerSchema = baseRegisterObject
  .extend({
    referralCode: z
      .string()
      .trim()
      .min(1, "A valid referral code is required to create an account.")
      .max(32),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

const rootRegisterSchema = baseRegisterObject
  .extend({
    referralCode: z.string().trim().max(32).optional().or(z.literal("")),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
  totpCode: z.string().trim().optional(),
  deviceFingerprint: z.string().max(128).optional(),
});

async function provisionUserLedgerAccounts(client: PoolClient, userId: string): Promise<void> {
  const categories = [
    { category: "user_available", type: "liability" },
    { category: "user_pending", type: "liability" },
    { category: "user_restricted", type: "liability" },
    { category: "user_invested_principal", type: "liability" },
    { category: "user_roi_wallet", type: "liability" },
    { category: "user_referral_pending", type: "liability" },
    { category: "user_referral_available", type: "liability" },
  ] as const;

  for (const item of categories) {
    await client.query(
      `INSERT INTO public.ledger_accounts (
        user_id, account_code, account_type, account_category, currency, is_system
      ) VALUES ($1, $2, $3, $4, 'USDT', FALSE)
      ON CONFLICT (account_code) DO NOTHING`,
      [userId, `USR:${userId}:${item.category}:USDT`, item.type, item.category]
    );
  }
}

export async function registerUser(
  rawInput: z.infer<typeof rootRegisterSchema>,
  meta: { ipAddress?: string; userAgent?: string; allowRootRegistration?: boolean }
) {
  const input = (meta.allowRootRegistration ? rootRegisterSchema : registerSchema).parse(rawInput);
  const email = input.email.toLowerCase();
  const env = getEnv();

  const outcome = await withSystemContext(async (client) => {
    // 1. Jurisdiction restriction check
    const settingRes = await client.query<{ setting_value: { restrictedCountries?: string[] } }>(
      `SELECT setting_value FROM public.platform_settings WHERE setting_key = 'compliance.jurisdictions'`
    );
    const restricted = settingRes.rows[0]?.setting_value?.restrictedCountries ?? [
      "KP", "IR", "SY", "CU", "RU",
    ];
    if (restricted.includes(input.country)) {
      await recordAuditLog(client, {
        actorRole: "anon",
        eventType: "compliance.restricted_registration_blocked",
        resourceType: "user",
        severity: "warning",
        details: { country: input.country, email },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      return {
        ok: false as const,
        error: new AppError(
          `Registration from jurisdiction ${input.country} is currently restricted under regulatory compliance policy.`,
          403,
          "RESTRICTED_JURISDICTION"
        ),
      };
    }

    // 2. Duplicate email check
    const existing = await client.query(`SELECT id FROM public.users WHERE email = $1`, [email]);
    if (existing.rowCount && existing.rowCount > 0) {
      throw new AppError("An account with this email already exists.", 409, "EMAIL_EXISTS");
    }

    // 3. Mandatory referral code lookup (new accounts require a valid active referral code)
    let sponsorUserId: string | null = null;
    let sponsorCodeId: string | null = null;
    let sponsorCode: string | null = null;

    const trimmedRef = input.referralCode?.trim() ?? "";
    if (!trimmedRef && !meta.allowRootRegistration) {
      throw new AppError(
        "A valid referral code is required to create an account.",
        400,
        "REFERRAL_CODE_REQUIRED"
      );
    }

    if (trimmedRef.length > 0) {
      const refCodeNormalized = trimmedRef.toUpperCase();
      const refRes = await client.query<{ id: string; user_id: string; code: string }>(
        `SELECT id, user_id, code FROM public.referral_codes
         WHERE code = $1 AND is_active = TRUE`,
        [refCodeNormalized]
      );
      if (!refRes.rows[0]) {
        throw new AppError("The provided referral code is invalid or inactive.", 400, "INVALID_REFERRAL_CODE");
      }
      sponsorCodeId = refRes.rows[0].id;
      sponsorUserId = refRes.rows[0].user_id;
      sponsorCode = refRes.rows[0].code;
    }

    // 4. Create user + profile + wallet + ledger accounts + referral code (immediately active — no verification required)
    const passwordHash = await hashPassword(input.password);
    const userInsert = await client.query<{ id: string }>(
      `INSERT INTO public.users (email, password_hash, status, email_verified, email_verified_at)
       VALUES ($1, $2, 'active', TRUE, NOW())
       RETURNING id`,
      [email, passwordHash]
    );
    const userId = userInsert.rows[0]!.id;

    await client.query(
      `INSERT INTO public.user_profiles (
        user_id, full_name, phone_number, country_code,
        jurisdiction_status, kyc_status, referred_by_user_id, referred_by_code
      ) VALUES ($1, $2, $3, $4, 'allowed', 'unverified', $5, $6)`,
      [userId, input.fullName, input.phoneNumber, input.country, sponsorUserId, sponsorCode]
    );

    await client.query(
      `INSERT INTO public.user_roles (user_id, role_id)
       SELECT $1, id FROM public.roles WHERE code = 'user'`,
      [userId]
    );

    await client.query(
      `INSERT INTO public.wallets (user_id, currency) VALUES ($1, 'USDT')`,
      [userId]
    );

    await provisionUserLedgerAccounts(client, userId);

    const ownReferralCode = `SV${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    await client.query(
      `INSERT INTO public.referral_codes (user_id, code, is_active) VALUES ($1, $2, TRUE)`,
      [userId, ownReferralCode]
    );

    // 5. Build up to 7-level referral attribution + arbitrary-depth closure tree
    if (sponsorUserId && sponsorCodeId) {
      await client.query(
        `INSERT INTO public.referrals (ancestor_user_id, descendant_user_id, level, referral_code_id)
         VALUES ($1, $2, 1, $3)
         ON CONFLICT (ancestor_user_id, descendant_user_id) DO NOTHING`,
        [sponsorUserId, userId, sponsorCodeId]
      );

      // Propagate ancestors levels 1..6 -> levels 2..7
      await client.query(
        `INSERT INTO public.referrals (ancestor_user_id, descendant_user_id, level, referral_code_id)
         SELECT r.ancestor_user_id, $1, r.level + 1, $2
         FROM public.referrals r
         WHERE r.descendant_user_id = $3 AND r.level < 7 AND r.status = 'active'
         ON CONFLICT (ancestor_user_id, descendant_user_id) DO NOTHING`,
        [userId, sponsorCodeId, sponsorUserId]
      );
    }

    await maintainClosureOnRegistration(client, {
      userId,
      sponsorUserId,
      sponsorCodeId,
      ipAddress: meta.ipAddress,
    });

    // 6. Email verification token (24h)
    const verificationToken = generateOpaqueToken(32);
    const tokenHash = sha256Hex(verificationToken);
    await client.query(
      `INSERT INTO public.user_auth_tokens (user_id, token_type, token_hash, expires_at)
       VALUES ($1, 'email_verification', $2, NOW() + INTERVAL '24 hours')`,
      [userId, tokenHash]
    );

    await dispatchNotification(client, {
      userId,
      templateCode: "account_registered",
      category: "auth",
      fallbackTitle: "Welcome to Royalty 7",
      fallbackMessage:
        "Your Royalty 7 account is active and ready to use. Sign in to deposit USDT, invest, and share your referral link.",
      metadata: {},
      sendEmailIfConfigured: false,
    });

    await recordAuditLog(client, {
      actorUserId: userId,
      actorRole: "user",
      eventType: "auth.user_registered",
      resourceType: "user",
      resourceId: userId,
      details: { country: input.country, hasReferralSponsor: Boolean(sponsorUserId) },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      ok: true as const,
      data: {
        userId,
        email,
        referralCode: ownReferralCode,
        referralUrl: `${env.NEXT_PUBLIC_APP_URL}/register?ref=${ownReferralCode}`,
        // Returned in dev/test only for automated verification workflows without an external SMTP relay
        devVerificationToken: env.NODE_ENV !== "production" ? verificationToken : undefined,
      },
    };
  });

  if (!outcome.ok) {
    throw outcome.error;
  }

  // Send branded welcome email with Login ID, Password & Referral Code outside DB transaction
  // (never persisted in DB notifications or audit logs; failures never block account creation).
  const appBaseUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const welcomeEmailStatus =
    env.NODE_ENV === "test"
      ? ("skipped" as const)
      : await sendWelcomeCredentialsEmail({
          to: outcome.data.email,
          fullName: input.fullName,
          email: outcome.data.email,
          password: input.password,
          referralCode: outcome.data.referralCode,
          referralUrl: outcome.data.referralUrl,
          loginUrl: `${appBaseUrl}/login`,
        });

  return {
    ...outcome.data,
    welcomeEmailStatus,
  };
}

export async function verifyEmailToken(rawToken: string) {
  const tokenHash = sha256Hex(rawToken.trim());
  return withSystemContext(async (client) => {
    const tokenRes = await client.query<{ id: string; user_id: string }>(
      `SELECT id, user_id FROM public.user_auth_tokens
       WHERE token_hash = $1
         AND token_type = 'email_verification'
         AND used_at IS NULL
         AND expires_at > NOW()`,
      [tokenHash]
    );
    const tok = tokenRes.rows[0];
    if (!tok) {
      throw new AppError("Verification token is invalid or expired.", 400, "INVALID_TOKEN");
    }

    await client.query(
      `UPDATE public.user_auth_tokens SET used_at = NOW() WHERE id = $1`,
      [tok.id]
    );
    await client.query(
      `UPDATE public.users
       SET email_verified = TRUE,
           email_verified_at = NOW(),
           status = CASE WHEN status = 'pending_verification' THEN 'active' ELSE status END
       WHERE id = $1`,
      [tok.user_id]
    );

    // Recalculate sponsor's matching progress when a direct referral verifies email
    const sponsorRes = await client.query<{ referred_by_user_id: string | null }>(
      `SELECT referred_by_user_id FROM public.user_profiles WHERE user_id = $1`,
      [tok.user_id]
    );
    if (sponsorRes.rows[0]?.referred_by_user_id) {
      await recalculateUserMatchingQualification(client, sponsorRes.rows[0].referred_by_user_id, {
        triggerEvent: "direct_referral_verified",
        triggerReferenceId: tok.user_id,
        recordedBy: tok.user_id,
        recordHistory: false,
      });
    }

    await dispatchNotification(client, {
      userId: tok.user_id,
      templateCode: "email_verified",
      category: "auth",
      fallbackTitle: "Email Verified",
      fallbackMessage: "Your email address has been verified.",
    });

    await recordAuditLog(client, {
      actorUserId: tok.user_id,
      actorRole: "user",
      eventType: "auth.email_verified",
      resourceType: "user",
      resourceId: tok.user_id,
    });

    return { verified: true, userId: tok.user_id };
  });
}

export async function loginUser(
  rawInput: z.infer<typeof loginSchema>,
  meta: { ipAddress?: string; userAgent?: string }
) {
  const input = loginSchema.parse(rawInput);
  const email = input.email.toLowerCase();

  const outcome = await withSystemContext(async (client) => {
    const userRes = await client.query<{
      id: string;
      email: string;
      password_hash: string;
      status: string;
      email_verified: boolean;
      mfa_enabled: boolean;
      mfa_secret_encrypted: string | null;
      mfa_backup_codes_hash: string[] | null;
      failed_login_attempts: number;
      locked_until: Date | null;
    }>(
      `SELECT id, email, password_hash, status, email_verified,
              mfa_enabled, mfa_secret_encrypted, mfa_backup_codes_hash,
              failed_login_attempts, locked_until
       FROM public.users WHERE email = $1`,
      [email]
    );

    const user = userRes.rows[0];
    if (!user) {
      await client.query(
        `INSERT INTO public.login_history (user_id, email_attempted, success, failure_reason, ip_address, user_agent, device_fingerprint)
         VALUES (NULL, $1, FALSE, 'unknown_email', $2::inet, $3, $4)`,
        [email, meta.ipAddress ?? null, meta.userAgent ?? null, input.deviceFingerprint ?? null]
      );
      return {
        ok: false as const,
        error: new AppError("Invalid email or password.", 401, "INVALID_CREDENTIALS"),
      };
    }

    if (user.status === "suspended" || user.status === "closed") {
      return {
        ok: false as const,
        error: new AppError(
          `Account is ${user.status}. Contact compliance support for review.`,
          403,
          "ACCOUNT_SUSPENDED"
        ),
      };
    }

    const passwordValid = await verifyPassword(input.password, user.password_hash);
    if (!passwordValid) {
      const nextAttempts = user.failed_login_attempts + 1;
      const shouldAlert = nextAttempts >= SUSPICIOUS_FAILED_ATTEMPTS && nextAttempts % SUSPICIOUS_FAILED_ATTEMPTS === 0;

      await client.query(
        `UPDATE public.users
         SET failed_login_attempts = $1,
             locked_until = NULL,
             lock_reason = NULL
         WHERE id = $2`,
        [nextAttempts, user.id]
      );

      await client.query(
        `INSERT INTO public.login_history (user_id, email_attempted, success, failure_reason, ip_address, user_agent, device_fingerprint)
         VALUES ($1, $2, FALSE, 'invalid_password', $3::inet, $4, $5)`,
        [
          user.id,
          email,
          meta.ipAddress ?? null,
          meta.userAgent ?? null,
          input.deviceFingerprint ?? null,
        ]
      );

      if (shouldAlert) {
        await client.query(
          `INSERT INTO public.compliance_alerts (
            user_id, alert_type, severity, title, description, related_resource_type, related_resource_id
          ) VALUES ($1, 'suspicious_login', 'medium', 'Repeated Failed Login Attempts', $2, 'user', $3)`,
          [
            user.id,
            `${nextAttempts} consecutive failed login attempts detected from IP ${meta.ipAddress ?? "unknown"}.`,
            user.id,
          ]
        );

        await dispatchNotification(client, {
          userId: user.id,
          templateCode: "security_alert",
          category: "security",
          variables: {
            message: `${nextAttempts} failed login attempts were detected on your account from IP ${meta.ipAddress ?? "unknown"}.`,
          },
          fallbackTitle: "Security Alert: Failed Login Attempts",
          fallbackMessage: `${nextAttempts} failed login attempts were detected on your account. If this was not you, please change your password.`,
        });
      }

      return {
        ok: false as const,
        error: new AppError("Invalid email or password.", 401, "INVALID_CREDENTIALS"),
      };
    }

    // 2FA enforcement disabled across Royalty 7
    const mfaVerified = false;

    await client.query(
      `UPDATE public.users
       SET failed_login_attempts = 0,
           locked_until = NULL,
           lock_reason = NULL,
           last_login_at = NOW(),
           last_login_ip = $1::inet
       WHERE id = $2`,
      [meta.ipAddress ?? null, user.id]
    );

    const profileRes = await client.query<{ country_code: string }>(
      `SELECT country_code FROM public.user_profiles WHERE user_id = $1`,
      [user.id]
    );

    const session = await createSessionRecord(client, {
      userId: user.id,
      mfaVerified,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      deviceFingerprint: input.deviceFingerprint,
      countryCode: profileRes.rows[0]?.country_code ?? null,
    });

    await client.query(
      `INSERT INTO public.login_history (user_id, email_attempted, success, ip_address, user_agent, device_fingerprint, country_code)
       VALUES ($1, $2, TRUE, $3::inet, $4, $5, $6)`,
      [
        user.id,
        email,
        meta.ipAddress ?? null,
        meta.userAgent ?? null,
        input.deviceFingerprint ?? null,
        profileRes.rows[0]?.country_code ?? null,
      ]
    );

    const roleRes = await client.query<{ code: string }>(
      `SELECT r.code FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id WHERE ur.user_id = $1`,
      [user.id]
    );
    const roles = roleRes.rows.map((r) => r.code);

    await recordAuditLog(client, {
      actorUserId: user.id,
      actorRole: roles[0] ?? "user",
      eventType: "auth.login_success",
      resourceType: "user_session",
      resourceId: session.sessionId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      ok: true as const,
      data: {
        requiresMfa: false as const,
        userId: user.id,
        email: user.email,
        roles,
        session,
      },
    };
  });

  if (!outcome.ok) {
    throw outcome.error;
  }
  return outcome.data;
}

export async function revokeSessionById(
  userId: string,
  sessionId: string
): Promise<void> {
  await withUserContext(userId, "user", async (client) => {
    await client.query(
      `UPDATE public.user_sessions
       SET is_active = FALSE, revoked_at = NOW(), revoke_reason = 'user_revoked'
       WHERE id = $1 AND user_id = $2`,
      [sessionId, userId]
    );
  });
}

export async function beginTotpSetup(userId: string, email: string) {
  const enrollment = await generateTotpEnrollment(email);
  const encryptedSecret = encryptSensitive(enrollment.secretBase32);

  await withSystemContext(async (client) => {
    await client.query(
      `UPDATE public.users
       SET mfa_secret_encrypted = $1,
           mfa_backup_codes_hash = $2::jsonb
       WHERE id = $3`,
      [encryptedSecret, JSON.stringify(enrollment.backupCodeHashes), userId]
    );
  });

  return {
    otpauthUri: enrollment.otpauthUri,
    qrCodeDataUrl: enrollment.qrCodeDataUrl,
    secretBase32: enrollment.secretBase32,
    backupCodes: enrollment.backupCodes,
  };
}

export async function enableTotpForUser(
  userId: string,
  sessionId: string,
  totpCode: string
) {
  return withSystemContext(async (client) => {
    const res = await client.query<{ mfa_secret_encrypted: string | null }>(
      `SELECT mfa_secret_encrypted FROM public.users WHERE id = $1`,
      [userId]
    );
    const enc = res.rows[0]?.mfa_secret_encrypted;
    if (!enc) {
      throw new AppError("MFA enrollment has not been initiated.", 400, "MFA_NOT_INITIATED");
    }
    const secret = decryptSensitive(enc);
    if (!verifyTotpCode(secret, totpCode)) {
      throw new AppError("Invalid 6-digit verification code.", 400, "INVALID_TOTP_CODE");
    }

    await client.query(`UPDATE public.users SET mfa_enabled = TRUE WHERE id = $1`, [userId]);
    await client.query(
      `UPDATE public.user_sessions SET mfa_verified = TRUE WHERE id = $1 AND user_id = $2`,
      [sessionId, userId]
    );

    await dispatchNotification(client, {
      userId,
      templateCode: "security_alert",
      category: "security",
      variables: { message: "Two-factor authentication (TOTP) has been enabled on your account." },
      fallbackTitle: "Two-Factor Authentication Enabled",
      fallbackMessage: "TOTP two-factor authentication is now active on your account.",
    });

    await recordAuditLog(client, {
      actorUserId: userId,
      actorRole: "user",
      eventType: "auth.mfa_enabled",
      resourceType: "user",
      resourceId: userId,
    });

    return { mfaEnabled: true };
  });
}

export async function disableTotpForUser(
  userId: string,
  currentPassword: string,
  totpCode: string
) {
  return withSystemContext(async (client) => {
    const res = await client.query<{
      password_hash: string;
      mfa_enabled: boolean;
      mfa_secret_encrypted: string | null;
    }>(
      `SELECT password_hash, mfa_enabled, mfa_secret_encrypted FROM public.users WHERE id = $1`,
      [userId]
    );
    const u = res.rows[0];
    if (!u || !u.mfa_enabled || !u.mfa_secret_encrypted) {
      throw new AppError("Two-factor authentication is not currently enabled.", 400, "MFA_NOT_ENABLED");
    }

    if (!(await verifyPassword(currentPassword, u.password_hash))) {
      throw new AppError("Current password is incorrect.", 401, "INVALID_PASSWORD");
    }

    const secret = decryptSensitive(u.mfa_secret_encrypted);
    if (!verifyTotpCode(secret, totpCode)) {
      throw new AppError("Invalid TOTP code.", 400, "INVALID_TOTP_CODE");
    }

    await client.query(
      `UPDATE public.users
       SET mfa_enabled = FALSE, mfa_secret_encrypted = NULL, mfa_backup_codes_hash = '[]'::jsonb
       WHERE id = $1`,
      [userId]
    );

    await recordAuditLog(client, {
      actorUserId: userId,
      actorRole: "user",
      eventType: "auth.mfa_disabled",
      resourceType: "user",
      resourceId: userId,
      severity: "warning",
    });

    return { mfaEnabled: false };
  });
}

export async function requestPasswordReset(
  rawEmail: string,
  options?: { requestedByAdminId?: string }
) {
  const email = rawEmail.trim().toLowerCase();
  const env = getEnv();

  return withSystemContext(async (client) => {
    const res = await client.query<{ id: string }>(
      `SELECT id FROM public.users WHERE email = $1`,
      [email]
    );
    const user = res.rows[0];
    if (!user) {
      return { accepted: true };
    }

    const rawToken = generateOpaqueToken(32);
    const tokenHash = sha256Hex(rawToken);
    const tokenType = options?.requestedByAdminId
      ? "admin_password_reset"
      : "password_reset";

    await client.query(
      `INSERT INTO public.user_auth_tokens (
        user_id, token_type, token_hash, expires_at, requested_by_admin_id
      ) VALUES ($1, $2, $3, NOW() + INTERVAL '1 hour', $4)`,
      [user.id, tokenType, tokenHash, options?.requestedByAdminId ?? null]
    );

    await dispatchNotification(client, {
      userId: user.id,
      templateCode: "security_alert",
      category: "security",
      variables: {
        message: `A password reset was requested for your account. Reset link: ${env.NEXT_PUBLIC_APP_URL}/forgot-password?token=${rawToken}`,
      },
      fallbackTitle: "Password Reset Requested",
      fallbackMessage: `Use this reset link within 1 hour: ${env.NEXT_PUBLIC_APP_URL}/forgot-password?token=${rawToken}`,
      metadata: {
        resetUrl: `${env.NEXT_PUBLIC_APP_URL}/forgot-password?token=${rawToken}`,
      },
    });

    await recordAuditLog(client, {
      actorUserId: options?.requestedByAdminId ?? user.id,
      actorRole: options?.requestedByAdminId ? "admin" : "user",
      eventType: "auth.password_reset_requested",
      resourceType: "user",
      resourceId: user.id,
    });

    return {
      accepted: true,
      devResetToken: env.NODE_ENV !== "production" ? rawToken : undefined,
    };
  });
}

export async function completePasswordReset(
  rawToken: string,
  newPassword: string
) {
  if (newPassword.length < 10) {
    throw new AppError("Password must be at least 10 characters.", 400, "WEAK_PASSWORD");
  }
  const tokenHash = sha256Hex(rawToken.trim());

  return withSystemContext(async (client) => {
    const res = await client.query<{ id: string; user_id: string }>(
      `SELECT id, user_id FROM public.user_auth_tokens
       WHERE token_hash = $1
         AND token_type IN ('password_reset', 'admin_password_reset')
         AND used_at IS NULL
         AND expires_at > NOW()`,
      [tokenHash]
    );
    const tok = res.rows[0];
    if (!tok) {
      throw new AppError("Reset token is invalid or expired.", 400, "INVALID_TOKEN");
    }

    const newHash = await hashPassword(newPassword);
    await client.query(
      `UPDATE public.user_auth_tokens SET used_at = NOW() WHERE id = $1`,
      [tok.id]
    );
    await client.query(
      `UPDATE public.users
       SET password_hash = $1,
           failed_login_attempts = 0,
           locked_until = NULL,
           lock_reason = NULL
       WHERE id = $2`,
      [newHash, tok.user_id]
    );
    // Revoke all active sessions on password reset
    await client.query(
      `UPDATE public.user_sessions
       SET is_active = FALSE, revoked_at = NOW(), revoke_reason = 'password_reset'
       WHERE user_id = $1 AND is_active = TRUE`,
      [tok.user_id]
    );

    await recordAuditLog(client, {
      actorUserId: tok.user_id,
      actorRole: "user",
      eventType: "auth.password_reset_completed",
      resourceType: "user",
      resourceId: tok.user_id,
    });

    return { reset: true };
  });
}

export async function changeUserPassword(
  userId: string,
  currentSessionId: string,
  currentPassword: string,
  newPassword: string
) {
  if (newPassword.length < 10) {
    throw new AppError("New password must be at least 10 characters.", 400, "WEAK_PASSWORD");
  }

  return withSystemContext(async (client) => {
    const res = await client.query<{ password_hash: string }>(
      `SELECT password_hash FROM public.users WHERE id = $1`,
      [userId]
    );
    const u = res.rows[0];
    if (!u || !(await verifyPassword(currentPassword, u.password_hash))) {
      throw new AppError("Current password is incorrect.", 401, "INVALID_PASSWORD");
    }

    const newHash = await hashPassword(newPassword);
    await client.query(`UPDATE public.users SET password_hash = $1 WHERE id = $2`, [
      newHash,
      userId,
    ]);
    await client.query(
      `UPDATE public.user_sessions
       SET is_active = FALSE, revoked_at = NOW(), revoke_reason = 'password_changed'
       WHERE user_id = $1 AND id <> $2 AND is_active = TRUE`,
      [userId, currentSessionId]
    );

    await dispatchNotification(client, {
      userId,
      templateCode: "security_alert",
      category: "security",
      variables: { message: "Your account password was changed. Other active sessions have been signed out." },
      fallbackTitle: "Password Changed",
      fallbackMessage: "Your password was updated and all other sessions were revoked.",
    });

    await recordAuditLog(client, {
      actorUserId: userId,
      actorRole: "user",
      eventType: "auth.password_changed",
      resourceType: "user",
      resourceId: userId,
    });

    return { changed: true };
  });
}

export const updateUserProfileSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address.").max(254).optional(),
  fullName: z.string().trim().min(2).max(120).optional(),
  phoneNumber: z.string().trim().min(6).max(30).optional(),
  notificationPreferences: z
    .object({
      email_security: z.boolean(),
      email_deposits: z.boolean(),
      email_withdrawals: z.boolean(),
      email_distributions: z.boolean(),
      in_app_all: z.boolean(),
    })
    .optional(),
});

export async function updateUserProfile(
  userId: string,
  rawInput: z.infer<typeof updateUserProfileSchema>
) {
  const parsed = updateUserProfileSchema.parse(rawInput);

  return withSystemContext(async (client) => {
    const userRes = await client.query<{ id: string; email: string }>(
      `SELECT id, email FROM public.users WHERE id = $1 FOR UPDATE`,
      [userId]
    );
    const current = userRes.rows[0];
    if (!current) {
      throw new AppError("User account not found.", 404, "USER_NOT_FOUND");
    }

    let finalEmail = current.email;
    let emailChanged = false;

    if (parsed.email) {
      const cleanEmail = parsed.email.toLowerCase();
      if (cleanEmail !== current.email.toLowerCase()) {
        const dup = await client.query(
          `SELECT 1 FROM public.users WHERE LOWER(email) = LOWER($1) AND id <> $2`,
          [cleanEmail, userId]
        );
        if (dup.rowCount && dup.rowCount > 0) {
          throw new AppError(
            "That email address is already registered to another account.",
            409,
            "DUPLICATE_EMAIL"
          );
        }

        await client.query(
          `UPDATE public.users
           SET email = $1
           WHERE id = $2`,
          [cleanEmail, userId]
        );

        finalEmail = cleanEmail;
        emailChanged = true;

        await recordAuditLog(client, {
          actorUserId: userId,
          actorRole: "user",
          eventType: "profile.email_changed",
          resourceType: "user",
          resourceId: userId,
          details: {
            previousEmail: current.email,
            newEmail: cleanEmail,
          },
        });

        await dispatchNotification(client, {
          userId,
          templateCode: "security_alert",
          category: "security",
          variables: {
            message: `Your account email address was updated from ${current.email} to ${cleanEmail}.`,
          },
          fallbackTitle: "Account Email Updated",
          fallbackMessage: `Your login and notification email has been updated to ${cleanEmail}.`,
        });
      }
    }

    if (parsed.fullName) {
      await client.query(
        `UPDATE public.user_profiles SET full_name = $1 WHERE user_id = $2`,
        [parsed.fullName, userId]
      );
    }
    if (parsed.phoneNumber) {
      await client.query(
        `UPDATE public.user_profiles SET phone_number = $1 WHERE user_id = $2`,
        [parsed.phoneNumber, userId]
      );
    }
    if (parsed.notificationPreferences) {
      await client.query(
        `UPDATE public.user_profiles SET notification_preferences = $1::jsonb WHERE user_id = $2`,
        [JSON.stringify(parsed.notificationPreferences), userId]
      );
    }

    return {
      updated: true,
      email: finalEmail,
      emailChanged,
    };
  });
}
