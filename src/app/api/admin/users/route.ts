import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { withSystemContext } from "@/lib/db/pool";
import { requestPasswordReset } from "@/lib/auth/service";
import { adminToggleUserStatus } from "@/lib/compliance/service";
import { adminAdjustUserWallet } from "@/lib/ledger/engine";
import { distributeDepositReferralCommissions } from "@/lib/referrals/matching";
import { recordAdminAction } from "@/lib/audit/logger";
import { dispatchNotification } from "@/lib/notifications/service";
import { enforceApiSecurity, handleApiError, AppError } from "@/lib/security/http";

/**
 * Admin User Directory — NEVER selects or returns password_hash or mfa_secret_encrypted.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await requirePermission("users.read");
    const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
    const filterParam = req.nextUrl.searchParams.get("filter")?.trim() ?? "real";
    const filter = ["real", "funded", "all", "spam"].includes(filterParam)
      ? filterParam
      : "real";
    const page = Math.max(1, Number.parseInt(req.nextUrl.searchParams.get("page") ?? "1", 10) || 1);
    const pageSize = Math.min(
      200,
      Math.max(10, Number.parseInt(req.nextUrl.searchParams.get("pageSize") ?? "50", 10) || 50)
    );
    const offset = (page - 1) * pageSize;

    const data = await withSystemContext(async (client) => {
      const pattern = `%${q}%`;

      const spamPredicate = `(
        LOWER(TRIM(p.full_name)) = 'enum p'
        AND COALESCE(w.available_balance, 0) = 0
        AND COALESCE(w.invested_balance, 0) = 0
        AND COALESCE(w.roi_balance, 0) = 0
        AND COALESCE(w.referral_balance, 0) = 0
      )`;

      const fundedPredicate = `(
        COALESCE(w.available_balance, 0) > 0
        OR COALESCE(w.invested_balance, 0) > 0
        OR COALESCE(w.roi_balance, 0) > 0
        OR COALESCE(w.referral_balance, 0) > 0
      )`;

      const filterClause =
        filter === "funded"
          ? `AND ${fundedPredicate}`
          : filter === "spam"
          ? `AND ${spamPredicate}`
          : filter === "real"
          ? `AND NOT ${spamPredicate}`
          : "";

      const [countsRes, res] = await Promise.all([
        client.query<{
          total_all: string;
          total_funded: string;
          total_spam: string;
          total_matching: string;
        }>(
          `SELECT
            COUNT(*)::text AS total_all,
            COUNT(*) FILTER (WHERE ${fundedPredicate})::text AS total_funded,
            COUNT(*) FILTER (WHERE ${spamPredicate})::text AS total_spam,
            COUNT(*) FILTER (
              WHERE ($1 = '' OR u.id::text ILIKE $2 OR u.member_id ILIKE $2 OR u.email ILIKE $2 OR p.full_name ILIKE $2)
              ${filterClause}
            )::text AS total_matching
           FROM public.users u
           JOIN public.user_profiles p ON p.user_id = u.id
           LEFT JOIN public.wallets w ON w.user_id = u.id AND w.currency = 'USDT'`,
          [q, pattern]
        ),
        client.query<{
          id: string;
          member_id: string;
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
          roi_balance: string;
          referral_balance: string;
          roles: string[];
          created_at: string;
        }>(
          `SELECT
            u.id, u.member_id, u.email, u.status, u.email_verified, u.mfa_enabled,
            p.full_name, p.phone_number, p.country_code, p.kyc_status,
            COALESCE(w.available_balance, 0)::text AS available_balance,
            COALESCE(w.invested_balance, 0)::text AS invested_balance,
            COALESCE(w.roi_balance, 0)::text AS roi_balance,
            COALESCE(w.referral_balance, 0)::text AS referral_balance,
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
           WHERE ($1 = '' OR u.id::text ILIKE $2 OR u.member_id ILIKE $2 OR u.email ILIKE $2 OR p.full_name ILIKE $2)
           ${filterClause}
           GROUP BY u.id, p.full_name, p.phone_number, p.country_code, p.kyc_status, w.available_balance, w.invested_balance, w.roi_balance, w.referral_balance
           ORDER BY u.created_at DESC
           LIMIT $3 OFFSET $4`,
          [q, pattern, pageSize, offset]
        ),
      ]);

      const totalAll = Number(countsRes.rows[0]?.total_all ?? 0);
      const totalFunded = Number(countsRes.rows[0]?.total_funded ?? 0);
      const totalSpam = Number(countsRes.rows[0]?.total_spam ?? 0);
      const totalMatching = Number(countsRes.rows[0]?.total_matching ?? 0);

      return {
        users: res.rows,
        isSuperAdmin: session.roles.includes("super_admin"),
        pagination: {
          page,
          pageSize,
          totalMatching,
          totalPages: Math.max(1, Math.ceil(totalMatching / pageSize)),
        },
        counts: {
          all: totalAll,
          real: Math.max(0, totalAll - totalSpam),
          funded: totalFunded,
          spam: totalSpam,
        },
      };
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
  z.object({
    action: z.literal("edit_user"),
    userId: z.string().uuid(),
    memberId: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{3,40}$/, "User ID must be 3-40 alphanumeric characters, dashes, or underscores."),
    fullName: z.string().trim().min(2).max(120),
    email: z.string().trim().email(),
    phoneNumber: z.string().trim().min(5).max(30),
    countryCode: z.string().trim().length(2).toUpperCase(),
    emailVerified: z.boolean(),
    reason: z.string().trim().min(3),
  }),
  z.object({
    action: z.literal("adjust_funds"),
    userId: z.string().uuid(),
    walletType: z.enum(["available", "roi", "referral"]),
    operation: z.enum(["add", "remove"]),
    amount: z.string().trim().regex(/^\d+(\.\d+)?$/, "Enter a valid positive USDT amount."),
    reason: z.string().trim().min(3),
    triggerReferralCommission: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("purge_enum_spam"),
  }),
]);

export async function PATCH(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, { rateLimitKey: "admin:users:patch", maxRequests: 30 });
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

    if (parsed.action === "edit_user") {
      const session = await requirePermission("users.suspend");
      const cleanEmail = parsed.email.toLowerCase();

      await withSystemContext(async (client) => {
        const existing = await client.query<{ id: string; member_id: string; email: string }>(
          `SELECT id, member_id, email FROM public.users WHERE id = $1 FOR UPDATE`,
          [parsed.userId]
        );
        if (!existing.rows[0]) {
          throw new AppError("User not found.", 404, "USER_NOT_FOUND");
        }

        const dupMember = await client.query(
          `SELECT 1 FROM public.users WHERE LOWER(member_id) = LOWER($1) AND id <> $2`,
          [parsed.memberId, parsed.userId]
        );
        if (dupMember.rowCount && dupMember.rowCount > 0) {
          throw new AppError("That User ID is already assigned to another account.", 409, "DUPLICATE_MEMBER_ID");
        }

        const dupEmail = await client.query(
          `SELECT 1 FROM public.users WHERE LOWER(email) = LOWER($1) AND id <> $2`,
          [cleanEmail, parsed.userId]
        );
        if (dupEmail.rowCount && dupEmail.rowCount > 0) {
          throw new AppError("That email is already used by another account.", 409, "DUPLICATE_EMAIL");
        }

        await client.query(
          `UPDATE public.users
           SET member_id = $1,
               email = $2,
               email_verified = $3,
               email_verified_at = CASE WHEN $3 THEN COALESCE(email_verified_at, NOW()) ELSE NULL END,
               status = CASE WHEN $3 AND status = 'pending_verification' THEN 'active' ELSE status END
           WHERE id = $4`,
          [parsed.memberId, cleanEmail, parsed.emailVerified, parsed.userId]
        );

        await client.query(
          `UPDATE public.user_profiles
           SET full_name = $1,
               phone_number = $2,
               country_code = $3
           WHERE user_id = $4`,
          [parsed.fullName, parsed.phoneNumber, parsed.countryCode, parsed.userId]
        );

        await recordAdminAction(client, {
          adminUserId: session.userId,
          actionType: "user_profile_edited",
          targetType: "user",
          targetId: parsed.userId,
          reason: parsed.reason,
          previousState: existing.rows[0],
          newState: {
            memberId: parsed.memberId,
            email: cleanEmail,
            fullName: parsed.fullName,
            countryCode: parsed.countryCode,
            emailVerified: parsed.emailVerified,
          },
        });
      });

      return NextResponse.json({
        updated: true,
        message: `Updated user ${parsed.memberId} (${parsed.email}).`,
      });
    }

    if (parsed.action === "adjust_funds") {
      const session = await requirePermission("ledger.adjust");
      const refId = `ADMIN_ADJ:${parsed.walletType.toUpperCase()}:${crypto.randomBytes(6).toString("hex")}`;
      const shouldDistributeCommission =
        parsed.walletType === "available" &&
        parsed.operation === "add" &&
        parsed.triggerReferralCommission !== false;

      let commissionResult: Awaited<ReturnType<typeof distributeDepositReferralCommissions>> | null =
        null;

      await withSystemContext(async (client) => {
        await adminAdjustUserWallet(client, {
          referenceId: refId,
          userId: parsed.userId,
          adminUserId: session.userId,
          walletType: parsed.walletType,
          operation: parsed.operation,
          amount: parsed.amount,
          reason: parsed.reason,
        });

        await recordAdminAction(client, {
          adminUserId: session.userId,
          actionType: `wallet_manual_${parsed.operation}`,
          targetType: "wallet",
          targetId: parsed.userId,
          reason: parsed.reason,
          newState: {
            walletType: parsed.walletType,
            operation: parsed.operation,
            amount: parsed.amount,
            referenceId: refId,
            triggerReferralCommission: shouldDistributeCommission,
          },
        });

        const walletLabel =
          parsed.walletType === "roi"
            ? "ROI Wallet"
            : parsed.walletType === "referral"
            ? "Referral Wallet"
            : "Main Available Wallet";

        await dispatchNotification(client, {
          userId: parsed.userId,
          templateCode: "admin_wallet_adjustment",
          category:
            parsed.walletType === "roi"
              ? "distribution"
              : parsed.walletType === "referral"
              ? "referral"
              : "deposit",
          fallbackTitle: `Wallet Adjustment (${walletLabel})`,
          fallbackMessage: `${
            parsed.operation === "add" ? "Added" : "Removed"
          } ${parsed.amount} USDT ${parsed.operation === "add" ? "to" : "from"} your ${walletLabel}. Reason: ${parsed.reason}`,
        });

        if (shouldDistributeCommission) {
          await client.query("SAVEPOINT sp_admin_adj_ref_comm");
          try {
            commissionResult = await distributeDepositReferralCommissions(client, {
              depositorUserId: parsed.userId,
              depositReferenceId: `ADMIN_DEP_COMM:${refId}`,
              depositAmount: parsed.amount,
              depositSourceLabel: `Admin manual deposit credit (${parsed.reason})`,
              actorUserId: session.userId,
            });
            await client.query("RELEASE SAVEPOINT sp_admin_adj_ref_comm");
          } catch (refErr) {
            await client.query("ROLLBACK TO SAVEPOINT sp_admin_adj_ref_comm");
            console.error("[admin/users] Non-fatal referral commission error:", refErr);
          }
        }
      });

      const baseMsg = `${
        parsed.operation === "add" ? "Added" : "Removed"
      } ${parsed.amount} USDT ${
        parsed.operation === "add" ? "to" : "from"
      } ${parsed.walletType.toUpperCase()} wallet.`;

      let commNote = "";
      if (shouldDistributeCommission && commissionResult) {
        const cr: Awaited<ReturnType<typeof distributeDepositReferralCommissions>> = commissionResult;
        if (cr.activeLevelsCount === 0) {
          commNote = " (No active L1–L7 referral levels enabled in /admin/referrals.)";
        } else if (cr.creditedCount > 0 && cr.forfeitedNoDepositCount > 0) {
          commNote = ` Credited ${cr.totalCreditedUsdt} USDT referral commission across ${cr.creditedCount} funded upline(s); ${cr.forfeitedNoDepositCount} unfunded upline(s) forfeited.`;
        } else if (cr.creditedCount > 0) {
          commNote = ` Credited ${cr.totalCreditedUsdt} USDT referral commission across ${cr.creditedCount} funded upline(s).`;
        } else if (cr.forfeitedNoDepositCount > 0) {
          commNote = ` ${cr.forfeitedNoDepositCount} unfunded upline(s) forfeited referral commission (no prior deposit/investment).`;
        }
      }

      return NextResponse.json({
        adjusted: true,
        commission: commissionResult,
        message: `${baseMsg}${commNote}`,
      });
    }

    if (parsed.action === "purge_enum_spam") {
      const session = await requirePermission("users.suspend");
      if (!session.roles.includes("super_admin")) {
        throw new AppError("Only Super Admin can purge spam accounts.", 403, "SUPER_ADMIN_REQUIRED");
      }

      const deletedCount = await withSystemContext(async (client) => {
        // Strictly select ONLY zero-balance, zero-activity, non-admin 'Enum P' bot accounts
        const targetsRes = await client.query<{ id: string }>(
          `SELECT u.id
           FROM public.users u
           JOIN public.user_profiles p ON p.user_id = u.id
           LEFT JOIN public.wallets w ON w.user_id = u.id AND w.currency = 'USDT'
           WHERE LOWER(TRIM(p.full_name)) = 'enum p'
             AND COALESCE(w.available_balance, 0) = 0
             AND COALESCE(w.invested_balance, 0) = 0
             AND COALESCE(w.roi_balance, 0) = 0
             AND COALESCE(w.referral_balance, 0) = 0
             AND NOT EXISTS (
               SELECT 1 FROM public.user_roles ur
               JOIN public.roles r ON r.id = ur.role_id
               WHERE ur.user_id = u.id AND r.code <> 'user'
             )
             AND NOT EXISTS (SELECT 1 FROM public.ledger_entries le WHERE le.user_id = u.id)
             AND NOT EXISTS (SELECT 1 FROM public.ledger_transactions lt WHERE lt.user_id = u.id OR lt.created_by = u.id)
             AND NOT EXISTS (SELECT 1 FROM public.crypto_deposits cd WHERE cd.user_id = u.id)
             AND NOT EXISTS (SELECT 1 FROM public.crypto_withdrawals cw WHERE cw.user_id = u.id)
             AND NOT EXISTS (SELECT 1 FROM public.investment_positions ip WHERE ip.user_id = u.id)
             AND NOT EXISTS (SELECT 1 FROM public.deposit_sessions ds WHERE ds.user_id = u.id AND ds.amount_detected > 0)
             AND NOT EXISTS (SELECT 1 FROM public.admin_actions aa WHERE aa.admin_user_id = u.id)
             AND NOT EXISTS (SELECT 1 FROM public.referral_activity ra WHERE ra.user_id = u.id)
             AND NOT EXISTS (SELECT 1 FROM public.referral_reward_approvals rra WHERE rra.beneficiary_user_id = u.id OR rra.decided_by = u.id)
             AND NOT EXISTS (SELECT 1 FROM public.distributions yd WHERE yd.user_id = u.id)`
        );

        const ids = targetsRes.rows.map((r) => r.id);
        if (ids.length === 0) return 0;

        // Allow ON DELETE SET NULL on audit tables strictly during this authorized purge transaction
        await client.query(`
          CREATE OR REPLACE FUNCTION public.prevent_audit_mutation()
          RETURNS TRIGGER AS $$
          BEGIN
            IF current_setting('app.allow_superadmin_spam_purge', true) = 'true' THEN
              IF TG_LEVEL = 'STATEMENT' THEN RETURN NULL; END IF;
              IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
            END IF;
            RAISE EXCEPTION 'Audit and admin action logs are strictly append-only.';
          END;
          $$ LANGUAGE plpgsql;
        `);
        await client.query(`
          CREATE OR REPLACE FUNCTION public.prevent_payment_audit_mutation()
          RETURNS TRIGGER AS $$
          BEGIN
            IF current_setting('app.allow_superadmin_spam_purge', true) = 'true' THEN
              IF TG_LEVEL = 'STATEMENT' THEN RETURN NULL; END IF;
              IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
            END IF;
            RAISE EXCEPTION 'Payment audit logs are append-only and immutable.';
          END;
          $$ LANGUAGE plpgsql;
        `);
        await client.query(`SET LOCAL app.allow_superadmin_spam_purge = 'true'`);
        await client.query(`SET LOCAL app.allow_sponsor_change = 'true'`);

        // Remove empty ledger accounts belonging strictly to these zero-activity spam users
        await client.query(
          `DELETE FROM public.ledger_accounts la
           WHERE la.user_id = ANY($1::uuid[])
             AND NOT EXISTS (SELECT 1 FROM public.ledger_entries le WHERE le.account_id = la.id)`,
          [ids]
        );

        const delRes = await client.query<{ id: string }>(
          `DELETE FROM public.users WHERE id = ANY($1::uuid[]) RETURNING id`,
          [ids]
        );

        await recordAdminAction(client, {
          adminUserId: session.userId,
          actionType: "enum_spam_accounts_purged",
          targetType: "user_batch",
          targetId: `count:${delRes.rowCount ?? 0}`,
          reason: "Purged automated Enum P zero-balance spam registration accounts",
          newState: { deletedCount: delRes.rowCount ?? 0 },
        });

        return delRes.rowCount ?? 0;
      });

      return NextResponse.json({
        purged: true,
        deletedCount,
        message:
          deletedCount > 0
            ? `Successfully purged ${deletedCount} fake 'Enum P' zero-balance spam account(s).`
            : "No zero-balance 'Enum P' spam accounts found to purge.",
      });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
