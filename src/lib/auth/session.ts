import { cookies } from "next/headers";
import type { PoolClient } from "pg";
import { getEnv } from "@/lib/env";
import { withSystemContext } from "@/lib/db/pool";
import { sha256Hex, generateOpaqueToken, hmacSign, hmacVerify } from "@/lib/auth/crypto";
import { AppError } from "@/lib/security/http";

export const SESSION_COOKIE_NAME = "sv_session";
export const MFA_PENDING_COOKIE_NAME = "sv_mfa_challenge";
const SESSION_TTL_HOURS = 24;

export type SystemRoleCode =
  | "user"
  | "super_admin"
  | "finance_admin"
  | "compliance_officer"
  | "support_admin"
  | "auditor";

export interface AuthenticatedSession {
  sessionId: string;
  userId: string;
  email: string;
  fullName: string;
  status: string;
  emailVerified: boolean;
  mfaEnabled: boolean;
  mfaVerified: boolean;
  kycStatus: string;
  countryCode: string;
  jurisdictionStatus: string;
  roles: SystemRoleCode[];
  permissions: string[];
  primaryRole: SystemRoleCode;
}

export function encodeSignedCookieValue(rawToken: string): string {
  const sig = hmacSign(rawToken);
  return `${rawToken}.${sig}`;
}

export function decodeSignedCookieValue(cookieVal: string): string | null {
  const dotIdx = cookieVal.lastIndexOf(".");
  if (dotIdx <= 0) return null;
  const rawToken = cookieVal.slice(0, dotIdx);
  const sig = cookieVal.slice(dotIdx + 1);
  if (!hmacVerify(rawToken, sig)) return null;
  return rawToken;
}

export async function createSessionRecord(
  client: PoolClient,
  input: {
    userId: string;
    mfaVerified: boolean;
    ipAddress?: string | null;
    userAgent?: string | null;
    deviceFingerprint?: string | null;
    countryCode?: string | null;
  }
): Promise<{ rawToken: string; sessionId: string; expiresAt: Date }> {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);

  const ua = input.userAgent ?? "unknown";
  const deviceLabel = ua.includes("Mac")
    ? "macOS Browser"
    : ua.includes("Windows")
    ? "Windows Browser"
    : ua.includes("iPhone") || ua.includes("Android")
    ? "Mobile Device"
    : "API / Web Client";

  const res = await client.query<{ id: string }>(
    `INSERT INTO public.user_sessions (
      user_id, token_hash, device_fingerprint, device_label,
      user_agent, ip_address, country_code, mfa_verified, is_active, expires_at
    ) VALUES ($1, $2, $3, $4, $5, $6::inet, $7, $8, TRUE, $9)
    RETURNING id`,
    [
      input.userId,
      tokenHash,
      input.deviceFingerprint ?? null,
      deviceLabel,
      ua,
      input.ipAddress ?? null,
      input.countryCode ?? null,
      input.mfaVerified,
      expiresAt,
    ]
  );

  return { rawToken, sessionId: res.rows[0]!.id, expiresAt };
}

export async function setSessionCookie(rawToken: string, expiresAt: Date): Promise<void> {
  const store = await cookies();
  const isHttps = getEnv().NEXT_PUBLIC_APP_URL.startsWith("https://");
  store.set(SESSION_COOKIE_NAME, encodeSignedCookieValue(rawToken), {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    expires: expiresAt,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE_NAME);
  store.delete(MFA_PENDING_COOKIE_NAME);
}

export async function getCurrentSession(): Promise<AuthenticatedSession | null> {
  const store = await cookies();
  const cookieVal = store.get(SESSION_COOKIE_NAME)?.value;
  if (!cookieVal) return null;
  const rawToken = decodeSignedCookieValue(cookieVal);
  if (!rawToken) return null;

  const tokenHash = sha256Hex(rawToken);

  return withSystemContext(async (client) => {
    const res = await client.query<{
      session_id: string;
      user_id: string;
      email: string;
      status: string;
      email_verified: boolean;
      mfa_enabled: boolean;
      mfa_verified: boolean;
      full_name: string;
      kyc_status: string;
      country_code: string;
      jurisdiction_status: string;
    }>(
      `SELECT
        s.id AS session_id,
        u.id AS user_id,
        u.email,
        u.status,
        u.email_verified,
        u.mfa_enabled,
        s.mfa_verified,
        p.full_name,
        p.kyc_status,
        p.country_code,
        p.jurisdiction_status
      FROM public.user_sessions s
      JOIN public.users u ON u.id = s.user_id
      JOIN public.user_profiles p ON p.user_id = u.id
      WHERE s.token_hash = $1
        AND s.is_active = TRUE
        AND s.revoked_at IS NULL
        AND s.expires_at > NOW()
        AND u.status IN ('active', 'pending_verification')`,
      [tokenHash]
    );

    const row = res.rows[0];
    if (!row) return null;

    await client.query(
      `UPDATE public.user_sessions SET last_active_at = NOW() WHERE id = $1`,
      [row.session_id]
    );

    const roleRes = await client.query<{ code: SystemRoleCode }>(
      `SELECT r.code
       FROM public.user_roles ur
       JOIN public.roles r ON r.id = ur.role_id
       WHERE ur.user_id = $1`,
      [row.user_id]
    );

    const permRes = await client.query<{ code: string }>(
      `SELECT DISTINCT perm.code
       FROM public.user_roles ur
       JOIN public.role_permissions rp ON rp.role_id = ur.role_id
       JOIN public.permissions perm ON perm.id = rp.permission_id
       WHERE ur.user_id = $1`,
      [row.user_id]
    );

    const roles = roleRes.rows.map((r) => r.code);
    const adminOrder: SystemRoleCode[] = [
      "super_admin",
      "compliance_officer",
      "finance_admin",
      "support_admin",
      "auditor",
      "user",
    ];
    const primaryRole =
      adminOrder.find((r) => roles.includes(r)) ?? "user";

    return {
      sessionId: row.session_id,
      userId: row.user_id,
      email: row.email,
      fullName: row.full_name,
      status: row.status,
      emailVerified: row.email_verified,
      mfaEnabled: row.mfa_enabled,
      mfaVerified: row.mfa_verified,
      kycStatus: row.kyc_status,
      countryCode: row.country_code,
      jurisdictionStatus: row.jurisdiction_status,
      roles,
      permissions: permRes.rows.map((p) => p.code),
      primaryRole,
    };
  });
}

export async function requireSession(): Promise<AuthenticatedSession> {
  const session = await getCurrentSession();
  if (!session) {
    throw new AppError("Authentication required.", 401, "UNAUTHORIZED");
  }
  return session;
}

export async function requirePermission(
  permissionCode: string
): Promise<AuthenticatedSession> {
  const session = await requireSession();
  if (
    !session.roles.includes("super_admin") &&
    !session.permissions.includes(permissionCode)
  ) {
    throw new AppError(
      `Missing required permission: ${permissionCode}`,
      403,
      "FORBIDDEN"
    );
  }
  return session;
}

export async function requireAnyAdminRole(): Promise<AuthenticatedSession> {
  const session = await requireSession();
  const adminRoles: SystemRoleCode[] = [
    "super_admin",
    "finance_admin",
    "compliance_officer",
    "support_admin",
    "auditor",
  ];
  if (!session.roles.some((r) => adminRoles.includes(r))) {
    throw new AppError("Administrative access required.", 403, "FORBIDDEN");
  }
  return session;
}
