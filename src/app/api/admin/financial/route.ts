import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { withSystemContext } from "@/lib/db/pool";
import {
  deleteLedgerTransaction,
  getLedgerAccountBalance,
  recordVerifiedFundingPoolInjection,
  reverseLedgerTransaction,
  runLedgerReconciliation,
} from "@/lib/ledger/engine";
import { recordAdminAction } from "@/lib/audit/logger";
import { AppError, enforceApiSecurity, handleApiError } from "@/lib/security/http";

export async function GET() {
  try {
    const session = await requirePermission("ledger.read");
    const data = await withSystemContext(async (client) => {
      const sysAccountsRes = await client.query<{
        id: string;
        account_code: string;
        account_type: string;
        account_category: string;
      }>(
        `SELECT id, account_code, account_type, account_category
         FROM public.ledger_accounts
         WHERE is_system = TRUE
         ORDER BY account_code ASC`
      );

      const systemBalances = [];
      for (const acc of sysAccountsRes.rows) {
        const bal = await getLedgerAccountBalance(client, acc.id);
        systemBalances.push({
          ...acc,
          balance: bal.toFixed(4),
        });
      }

      const liabilitiesRes = await client.query<{
        available: string;
        pending: string;
        restricted: string;
        invested: string;
      }>(
        `SELECT
          COALESCE(SUM(available_balance), 0)::text AS available,
          COALESCE(SUM(pending_balance), 0)::text AS pending,
          COALESCE(SUM(restricted_balance), 0)::text AS restricted,
          COALESCE(SUM(invested_balance), 0)::text AS invested
         FROM public.wallets WHERE currency = 'USDT'`
      );

      const recentLedger = await client.query(
        `SELECT lt.id, lt.reference_id, lt.transaction_type, lt.amount::text,
                lt.status, lt.description, lt.created_at::text, u.email AS user_email
         FROM public.ledger_transactions lt
         LEFT JOIN public.users u ON u.id = lt.user_id
         ORDER BY lt.created_at DESC
         LIMIT 80`
      );

      const reconRecords = await client.query(
        `SELECT id, run_type, currency, status, expected_total::text,
                actual_total::text, variance::text, details, created_at::text
         FROM public.reconciliation_records
         ORDER BY created_at DESC
         LIMIT 25`
      );

      return {
        systemBalances,
        clientLiabilities: liabilitiesRes.rows[0],
        ledgerTransactions: recentLedger.rows,
        reconciliationRecords: reconRecords.rows,
        isSuperAdmin: session.roles.includes("super_admin"),
      };
    });

    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

const finActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("reconcile") }),
  z.object({
    action: z.literal("inject_pool"),
    poolCategory: z.enum([
      "platform_yield_funding_pool",
      "platform_referral_funding_pool",
    ]),
    amount: z.string().regex(/^\d+(\.\d+)?$/),
    fundingSourceReference: z.string().trim().min(5),
  }),
  z.object({
    action: z.literal("reverse_transaction"),
    originalTransactionId: z.string().uuid(),
    reason: z.string().trim().min(5),
  }),
  z.object({
    action: z.literal("delete_transaction"),
    transactionId: z.string().uuid(),
    reason: z.string().trim().min(3).optional(),
  }),
]);

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, { rateLimitKey: "admin:financial:post", maxRequests: 25 });
  if (blocked) return blocked;

  try {
    const body = await req.json();
    const parsed = finActionSchema.parse(body);

    if (parsed.action === "reconcile") {
      const session = await requirePermission("ledger.read");
      const res = await withSystemContext(async (client) => {
        return runLedgerReconciliation(client, session.userId);
      });
      return NextResponse.json(res);
    }

    const session = await requirePermission("ledger.adjust");
    if (parsed.action === "inject_pool") {
      const res = await withSystemContext(async (client) => {
        const posted = await recordVerifiedFundingPoolInjection(client, {
          referenceId: `POOL_INJ:${parsed.poolCategory}:${Date.now()}`,
          poolCategory: parsed.poolCategory,
          amount: parsed.amount,
          fundingSourceReference: parsed.fundingSourceReference,
          adminUserId: session.userId,
        });
        await recordAdminAction(client, {
          adminUserId: session.userId,
          actionType: "funding_pool_injection",
          targetType: "ledger_transaction",
          targetId: posted.transactionId,
          reason: parsed.fundingSourceReference,
          newState: { pool: parsed.poolCategory, amount: parsed.amount },
        });
        return posted;
      });
      return NextResponse.json(res, { status: 201 });
    }

    if (parsed.action === "delete_transaction") {
      if (!session.roles.includes("super_admin")) {
        throw new AppError(
          "Only Super Admin can delete ledger transactions.",
          403,
          "SUPER_ADMIN_REQUIRED"
        );
      }
      const reason = parsed.reason || "Deleted by Super Admin from Financial Ledger Explorer";
      const res = await withSystemContext(async (client) => {
        const del = await deleteLedgerTransaction(client, {
          transactionId: parsed.transactionId,
          adminUserId: session.userId,
          reason,
        });
        await recordAdminAction(client, {
          adminUserId: session.userId,
          actionType: "ledger_transaction_deleted",
          targetType: "ledger_transaction",
          targetId: parsed.transactionId,
          reason,
          previousState: {
            referenceId: del.referenceId,
            transactionType: del.transactionType,
            amount: del.amount,
            userId: del.userId,
            entriesDeleted: del.entriesDeleted,
            walletClamped: del.walletClamped,
          },
        });
        return del;
      });
      return NextResponse.json(res);
    }

    const res = await withSystemContext(async (client) => {
      const rev = await reverseLedgerTransaction(client, {
        originalTransactionId: parsed.originalTransactionId,
        adminUserId: session.userId,
        reason: parsed.reason,
      });
      await recordAdminAction(client, {
        adminUserId: session.userId,
        actionType: "ledger_transaction_reversed",
        targetType: "ledger_transaction",
        targetId: parsed.originalTransactionId,
        reason: parsed.reason,
      });
      return rev;
    });
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
