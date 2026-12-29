import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { withSystemContext } from "@/lib/db/pool";
import {
  adminReviewWithdrawal,
  settleApprovedWithdrawal,
} from "@/lib/withdrawals/service";
import { ensureWithdrawalMigration0015 } from "@/lib/withdrawals/ensure-migration";
import {
  checkBep20WithdrawalOnChain,
  createBep20WithdrawalPayoutRecord,
  executeTwoHopBep20Withdrawal,
  getWithdrawalRelaysBnbSummary,
  getWithdrawalTreasuryHealth,
  reclaimAllWithdrawalRelaysBnbToMaster,
  reclaimBnbFromWithdrawalRelay,
} from "@/lib/bep20-gateway/withdrawal-payout";
import { getBscScanAddressUrl, getBscScanTxUrl } from "@/lib/bep20-gateway/config";
import { AppError, enforceApiSecurity, handleApiError } from "@/lib/security/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  try {
    const session = await requirePermission("withdrawals.read");
    await ensureWithdrawalMigration0015();

    const [treasury, relayBnbSummary, dbData] = await Promise.all([
      getWithdrawalTreasuryHealth(),
      getWithdrawalRelaysBnbSummary().catch(() => null),
      withSystemContext(async (client) => {
        const schemaCheck = await client.query<{ has_payouts: boolean }>(
          `SELECT (to_regclass('public.bep20_withdrawal_payouts') IS NOT NULL) AS has_payouts`
        );
        const hasPayoutsTable = Boolean(schemaCheck.rows[0]?.has_payouts);

        if (hasPayoutsTable) {
          const res = await client.query<{
            id: string;
            user_id: string;
            user_email: string;
            kyc_status: string;
            network: string;
            amount: string;
            fee_amount: string;
            net_amount: string;
            destination_address: string;
            sanctions_check_status: string;
            risk_score: number;
            status: string;
            rejection_reason: string | null;
            tx_hash: string | null;
            created_at: string;
            payout_id: string | null;
            relay_address: string | null;
            relay_derivation_path: string | null;
            master_tx_hash: string | null;
            gas_tx_hash: string | null;
            gas_bnb_sent: string | null;
            user_tx_hash: string | null;
            confirmations: number | null;
            required_confirmations: number | null;
            payout_status: string | null;
            retry_count: number | null;
            error_log: string | null;
            last_checked_at: string | null;
            bnb_reclaim_tx_hash: string | null;
            bnb_reclaimed_amount: string | null;
            bnb_reclaimed_at: string | null;
          }>(
            `SELECT
              w.id, w.user_id, u.email AS user_email, p.kyc_status,
              w.network, w.amount::text, w.fee_amount::text, w.net_amount::text,
              w.destination_address, w.sanctions_check_status, w.risk_score,
              w.status, w.rejection_reason, w.tx_hash, w.created_at::text,
              bp.id AS payout_id, bp.relay_address, bp.relay_derivation_path,
              bp.master_tx_hash, bp.gas_tx_hash, bp.gas_bnb_sent::text, bp.user_tx_hash,
              bp.confirmations, bp.required_confirmations, bp.status AS payout_status,
              bp.retry_count, bp.error_log, bp.last_checked_at::text,
              bp.bnb_reclaim_tx_hash, bp.bnb_reclaimed_amount::text, bp.bnb_reclaimed_at::text
             FROM public.crypto_withdrawals w
             JOIN public.users u ON u.id = w.user_id
             JOIN public.user_profiles p ON p.user_id = u.id
             LEFT JOIN public.bep20_withdrawal_payouts bp ON bp.withdrawal_id = w.id
             ORDER BY w.created_at DESC
             LIMIT 100`
          );

          return {
            migrationPending: false,
            withdrawals: res.rows.map((r) => {
              const finalHash = r.user_tx_hash || r.tx_hash;
              return {
                ...r,
                tx_hash: finalHash,
                destinationExplorerUrl: getBscScanAddressUrl(r.destination_address),
                explorerTxUrl: finalHash ? getBscScanTxUrl(finalHash) : null,
                payout: r.payout_id
                  ? {
                      id: r.payout_id,
                      relayAddress: r.relay_address,
                      relayDerivationPath: r.relay_derivation_path,
                      relayExplorerUrl: r.relay_address
                        ? getBscScanAddressUrl(r.relay_address)
                        : null,
                      masterTxHash: r.master_tx_hash,
                      masterTxExplorerUrl: r.master_tx_hash
                        ? getBscScanTxUrl(r.master_tx_hash)
                        : null,
                      gasTxHash: r.gas_tx_hash,
                      gasTxExplorerUrl: r.gas_tx_hash ? getBscScanTxUrl(r.gas_tx_hash) : null,
                      gasBnbSent: r.gas_bnb_sent,
                      userTxHash: r.user_tx_hash,
                      userTxExplorerUrl: r.user_tx_hash
                        ? getBscScanTxUrl(r.user_tx_hash)
                        : null,
                      confirmations: r.confirmations ?? 0,
                      requiredConfirmations: r.required_confirmations ?? 15,
                      status: r.payout_status,
                      retryCount: r.retry_count ?? 0,
                      errorLog: r.error_log,
                      lastCheckedAt: r.last_checked_at,
                      bnbReclaimTxHash: r.bnb_reclaim_tx_hash,
                      bnbReclaimExplorerUrl: r.bnb_reclaim_tx_hash
                        ? getBscScanTxUrl(r.bnb_reclaim_tx_hash)
                        : null,
                      bnbReclaimedAmount: r.bnb_reclaimed_amount,
                      bnbReclaimedAt: r.bnb_reclaimed_at,
                    }
                  : null,
              };
            }),
          };
        }

        const res = await client.query<{
          id: string;
          user_id: string;
          user_email: string;
          kyc_status: string;
          network: string;
          amount: string;
          fee_amount: string;
          net_amount: string;
          destination_address: string;
          sanctions_check_status: string;
          risk_score: number;
          status: string;
          rejection_reason: string | null;
          tx_hash: string | null;
          created_at: string;
        }>(
          `SELECT
            w.id, w.user_id, u.email AS user_email, p.kyc_status,
            w.network, w.amount::text, w.fee_amount::text, w.net_amount::text,
            w.destination_address, w.sanctions_check_status, w.risk_score,
            w.status, w.rejection_reason, w.tx_hash, w.created_at::text
           FROM public.crypto_withdrawals w
           JOIN public.users u ON u.id = w.user_id
           JOIN public.user_profiles p ON p.user_id = u.id
           ORDER BY w.created_at DESC
           LIMIT 100`
        );
        return {
          migrationPending: true,
          withdrawals: res.rows.map((r) => ({
            ...r,
            destinationExplorerUrl: getBscScanAddressUrl(r.destination_address),
            explorerTxUrl: r.tx_hash ? getBscScanTxUrl(r.tx_hash) : null,
            payout: null,
          })),
        };
      }),
    ]);

    const enrichedWithdrawals = dbData.withdrawals.map((w) => ({
      ...w,
      liveRelayBnb: relayBnbSummary?.balancesByWithdrawal[w.id] ?? null,
    }));

    return NextResponse.json({
      migrationPending: dbData.migrationPending,
      withdrawals: enrichedWithdrawals,
      treasury,
      relayBnbSummary,
      isSuperAdmin: session.roles.includes("super_admin"),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const wdActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("confirm_and_transfer"),
    withdrawalId: z.string().uuid(),
    reason: z.string().trim().min(3).optional(),
  }),
  z.object({
    action: z.literal("approve"),
    withdrawalId: z.string().uuid(),
    reason: z.string().trim().min(3),
  }),
  z.object({
    action: z.literal("reject"),
    withdrawalId: z.string().uuid(),
    reason: z.string().trim().min(5),
  }),
  z.object({
    action: z.literal("settle"),
    withdrawalId: z.string().uuid(),
    mode: z.enum(["external_kms", "manual_verified_hash"]),
    txHash: z.string().trim().optional(),
  }),
  z.object({
    action: z.literal("execute_auto_payout"),
    withdrawalId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("check_bscscan"),
    withdrawalId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("reclaim_bnb"),
    withdrawalId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("reclaim_all_bnb"),
  }),
  z.object({
    action: z.literal("delete"),
    withdrawalId: z.string().uuid(),
  }),
]);

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, {
    rateLimitKey: "admin:withdrawals:post",
    maxRequests: 25,
  });
  if (blocked) return blocked;

  try {
    const session = await requirePermission("withdrawals.read");
    await ensureWithdrawalMigration0015();
    const body = await req.json();
    const parsed = wdActionSchema.parse(body);

    if (parsed.action === "check_bscscan") {
      const payout = await checkBep20WithdrawalOnChain(parsed.withdrawalId);
      return NextResponse.json({
        withdrawalId: parsed.withdrawalId,
        status: payout?.withdrawalStatus ?? "Pending",
        payout,
      });
    }

    // HARD RBAC GATE: Only Super Admin may confirm, approve, reject, or transfer withdrawal funds
    if (!session.roles.includes("super_admin")) {
      throw new AppError(
        "Only Super Admin can confirm, reject, or transfer withdrawal funds.",
        403,
        "SUPER_ADMIN_REQUIRED"
      );
    }

    if (parsed.action === "reclaim_bnb") {
      const result = await reclaimBnbFromWithdrawalRelay(parsed.withdrawalId, session.userId);
      return NextResponse.json({
        withdrawalId: parsed.withdrawalId,
        action: "reclaim_bnb",
        result,
      });
    }

    if (parsed.action === "reclaim_all_bnb") {
      const bulkSummary = await reclaimAllWithdrawalRelaysBnbToMaster(session.userId);
      return NextResponse.json({
        action: "reclaim_all_bnb",
        bulkSummary,
      });
    }

    if (parsed.action === "delete") {
      const deleted = await withSystemContext(async (client) => {
        const res = await client.query<{ id: string }>(
          `DELETE FROM public.crypto_withdrawals WHERE id = $1 RETURNING id`,
          [parsed.withdrawalId]
        );
        return res.rows[0] ?? null;
      });
      if (!deleted) {
        throw new AppError("Withdrawal not found.", 404, "WITHDRAWAL_NOT_FOUND");
      }
      return NextResponse.json({
        action: "delete",
        withdrawalId: parsed.withdrawalId,
        deleted: true,
      });
    }

    if (parsed.action === "confirm_and_transfer") {
      const currentWd = await withSystemContext(async (client) => {
        const wdRes = await client.query<{
          id: string;
          user_id: string;
          destination_address: string;
          net_amount: string;
          status: string;
        }>(
          `SELECT id, user_id, destination_address, net_amount::text, status
           FROM public.crypto_withdrawals WHERE id = $1`,
          [parsed.withdrawalId]
        );
        return wdRes.rows[0] ?? null;
      });
      if (!currentWd) {
        throw new AppError("Withdrawal not found.", 404, "WITHDRAWAL_NOT_FOUND");
      }
      if (currentWd.status === "Completed" || currentWd.status === "Rejected") {
        throw new AppError(
          `Cannot confirm withdrawal in status ${currentWd.status}.`,
          400,
          "INVALID_STATE"
        );
      }

      // Step 1: Record explicit Super Admin confirmation & approval
      if (currentWd.status === "Pending" || currentWd.status === "Under Review") {
        await adminReviewWithdrawal({
          withdrawalId: parsed.withdrawalId,
          adminUserId: session.userId,
          decision: "approve",
          reason: parsed.reason || "Confirmed by Super Admin for 2-hop BEP-20 transfer",
        });
      }

      // Step 2: Ensure unique relay payout record exists
      await withSystemContext(async (client) => {
        const existing = await client.query<{ id: string }>(
          `SELECT id FROM public.bep20_withdrawal_payouts WHERE withdrawal_id = $1`,
          [parsed.withdrawalId]
        );
        if (!existing.rowCount) {
          await createBep20WithdrawalPayoutRecord(client, {
            withdrawalId: currentWd.id,
            userId: currentWd.user_id,
            destinationAddress: currentWd.destination_address,
            amountUsdt: currentWd.net_amount,
            initialWithdrawalStatus: "Approved",
          });
        }
      });

      // Step 3: Execute 2-Hop BEP-20 Transfer (Master Wallet -> Unique Relay -> User Beneficiary)
      const payout = await executeTwoHopBep20Withdrawal(parsed.withdrawalId);
      return NextResponse.json({
        withdrawalId: parsed.withdrawalId,
        status: payout?.withdrawalStatus ?? "Processing",
        payout,
      });
    }

    if (parsed.action === "approve" || parsed.action === "reject") {
      const res = await adminReviewWithdrawal({
        withdrawalId: parsed.withdrawalId,
        adminUserId: session.userId,
        decision: parsed.action,
        reason: parsed.reason,
      });
      return NextResponse.json(res);
    }

    if (parsed.action === "execute_auto_payout") {
      await withSystemContext(async (client) => {
        const wdRes = await client.query<{
          id: string;
          user_id: string;
          destination_address: string;
          net_amount: string;
          status: string;
        }>(
          `SELECT id, user_id, destination_address, net_amount::text, status
           FROM public.crypto_withdrawals WHERE id = $1`,
          [parsed.withdrawalId]
        );
        const wd = wdRes.rows[0];
        if (!wd) throw new AppError("Withdrawal not found.", 404, "WITHDRAWAL_NOT_FOUND");
        if (wd.status === "Completed" || wd.status === "Rejected") {
          throw new AppError(
            `Cannot auto-payout withdrawal in status ${wd.status}.`,
            400,
            "INVALID_STATE"
          );
        }

        if (wd.status === "Pending" || wd.status === "Under Review") {
          await client.query(
            `UPDATE public.crypto_withdrawals
             SET status = 'Processing', processed_at = COALESCE(processed_at, NOW())
             WHERE id = $1`,
            [wd.id]
          );
        }

        const existing = await client.query<{ id: string }>(
          `SELECT id FROM public.bep20_withdrawal_payouts WHERE withdrawal_id = $1`,
          [parsed.withdrawalId]
        );
        if (!existing.rowCount) {
          await createBep20WithdrawalPayoutRecord(client, {
            withdrawalId: wd.id,
            userId: wd.user_id,
            destinationAddress: wd.destination_address,
            amountUsdt: wd.net_amount,
            initialWithdrawalStatus: "Processing",
          });
        }
      });

      const payout = await executeTwoHopBep20Withdrawal(parsed.withdrawalId);
      return NextResponse.json({
        withdrawalId: parsed.withdrawalId,
        status: payout?.withdrawalStatus ?? "Processing",
        payout,
      });
    }

    const res = await settleApprovedWithdrawal({
      withdrawalId: parsed.withdrawalId,
      adminUserId: session.userId,
      mode: parsed.mode,
      txHash: parsed.txHash,
    });
    return NextResponse.json(res);
  } catch (err) {
    return handleApiError(err);
  }
}
