import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { withSystemContext } from "@/lib/db/pool";
import { requestPasswordReset } from "@/lib/auth/service";
import { adminToggleUserStatus } from "@/lib/compliance/service";
import { recordAdminAction } from "@/lib/audit/logger";
import { enforceApiSecurity, handleApiError, AppError } from "@/lib/security/http";

/**
 * Admin User Directory — NEVER selects or returns password_hash or mfa_secret_encrypted.
 */
export async function GET(req: NextRequest) {
  try {
    await requirePermission("users.read");
    const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";

    const data = await withSystemContext(async (client) => {
      const pattern = `%${q}%`;
      const res = await client.query<{
        id: string;
        email: string;
        status: string;
        email_verified: boolean;
        mfa_enabled: boolean;
        full_name: string;
        phone_number: string;
        country_code: string;
        kyc_status: string;
        available_balance: string;
        invested_balance: string;
        roles: string[];
        created_at: string;
      }>(
        `SELECT
          u.id, u.email, u.status, u.email_verified, u.mfa_enabled,
          p.full_name, p.phone_number, p.country_code, p.kyc_status,
          COALESCE(w.available_balance, 0)::text AS available_balance,
          COALESCE(w.invested_balance, 0)::text AS invested_balance,
          COALESCE(
            ARRAY_AGG(r.code) FILTER (WHERE r.code IS NOT NULL),
            ARRAY['user']::text[]
          ) AS roles,
          u.created_at::text
         FROM public.users u
         JOIN public.user_profiles p ON p.user_id = u.id
         LEFT JOIN public.wallets w ON w.user_id = u.id AND w.currency = 'USDT'
         LEFT JOIN public.user_roles ur ON ur.user_id = u.id
         LEFT JOIN public.roles r ON r.id = ur.role_id
         WHERE ($1 = '' OR u.id::text ILIKE $2 OR u.email ILIKE $2 OR p.full_name ILIKE $2)
         GROUP BY u.id, p.full_name, p.phone_number, p.country_code, p.kyc_status, w.available_balance, w.invested_balance
         ORDER BY u.created_at DESC
         LIMIT 100`,
        [q, pattern]
      );

      return { users: res.rows };
    });

    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

const userActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("suspend"),
    userId: z.string().uuid(),
    reason: z.string().trim().min(5),
  }),
  z.object({
    action: z.literal("reactivate"),
    userId: z.string().uuid(),
    reason: z.string().trim().min(5),
  }),
  z.object({
    action: z.literal("initiate_password_reset"),
    userId: z.string().uuid(),
    reason: z.string().trim().min(3),
  }),
  z.object({
    action: z.literal("assign_role"),
    userId: z.string().uuid(),
    roleCode: z.enum([
      "user",
      "super_admin",
      "finance_admin",
      "compliance_officer",
      "support_admin",
      "auditor",
    ]),
    reason: z.string().trim().min(3),
  }),
]);

export async function PATCH(req: NextRequest) {
  const blocked = enforceApiSecurity(req, { rateLimitKey: "admin:users:patch", maxRequests: 30 });
  if (blocked) return blocked;

  try {
    const body = await req.json();
    const parsed = userActionSchema.parse(body);

    if (parsed.action === "suspend" || parsed.action === "reactivate") {
      const session = await requirePermission("users.suspend");
      const result = await adminToggleUserStatus({
        targetUserId: parsed.userId,
        adminUserId: session.userId,
        nextStatus: parsed.action === "suspend" ? "suspended" : "active",
        reason: parsed.reason,
      });
      return NextResponse.json(result);
    }

    if (parsed.action === "initiate_password_reset") {
      const session = await requirePermission("users.reset_password");
      const email = await withSystemContext(async (client) => {
        const uRes = await client.query<{ email: string }>(
          `SELECT email FROM public.users WHERE id = $1`,
          [parsed.userId]
        );
        if (!uRes.rows[0]) throw new AppError("User not found.", 404, "USER_NOT_FOUND");
        await recordAdminAction(client, {
          adminUserId: session.userId,
          actionType: "user_password_reset_dispatched",
          targetType: "user",
          targetId: parsed.userId,
          reason: parsed.reason,
        });
        return uRes.rows[0].email;
      });
      await requestPasswordReset(email, { requestedByAdminId: session.userId });
      return NextResponse.json({
        dispatched: true,
        message: "Secure password reset email/token dispatched to user.",
      });
    }

    if (parsed.action === "assign_role") {
      const session = await requirePermission("roles.manage");
      await withSystemContext(async (client) => {
        await client.query(
          `INSERT INTO public.user_roles (user_id, role_id, assigned_by)
           SELECT $1, id, $2 FROM public.roles WHERE code = $3
           ON CONFLICT DO NOTHING`,
          [parsed.userId, session.userId, parsed.roleCode]
        );
        await recordAdminAction(client, {
          adminUserId: session.userId,
          actionType: "role_assigned",
          targetType: "user",
          targetId: parsed.userId,
          reason: parsed.reason,
          newState: { roleCode: parsed.roleCode },
        });
      });
      return NextResponse.json({ assigned: true, roleCode: parsed.roleCode });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
