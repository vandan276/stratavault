import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { withUserContext } from "@/lib/db/pool";
import { settleDueDailyRoiDistributions } from "@/lib/investments/service";
import { add } from "@/lib/math/decimal";
import { submitVerifiedOtpBep20Withdrawal } from "@/lib/withdrawals/service";
import { ensureWithdrawalMigration0015 } from "@/lib/withdrawals/ensure-migration";
import { getBscScanAddressUrl, getBscScanTxUrl } from "@/lib/bep20-gateway/config";
import { inspectMasterWalletSignerConfig } from "@/lib/bep20-gateway/hd-wallet";
import { getEnv } from "@/lib/env";
import { AppError, enforceApiSecurity, handleApiError } from "@/lib/security/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function isMigrationMissingError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  const msg = err instanceof Error ? err.message : "";
  return (
    code === "42P01" ||
    code === "42703" ||
    msg.includes("bep20_withdrawal_payouts") ||
    msg.includes("withdrawal_otps") ||
    msg.includes("bscscan_verified")
  );
}

export async function GET() {
  try {
    const session = await requireSession();
    await ensureWithdrawalMigration0015();
    try {
      await settleDueDailyRoiDistributions({ userId: session.userId });
    } catch (err) {
      console.error("[api/withdrawals] Daily ROI catch-up check failed:", err);
    }

    const env = getEnv();
    const signerInfo = inspectMasterWalletSignerConfig();

    const data = await withUserContext(session.userId, session.primaryRole, async (client) => {
      const walletRes = await client.query<{
        available_balance: string;
        invested_balance: string;
        restricted_balance: string;
        roi_balance: string;
        referral_balance: string;
      }>(
        `SELECT available_balance::text, invested_balance::text, restricted_balance::text,
                roi_balance::text, referral_balance::text
         FROM public.wallets
         WHERE user_id = $1 AND currency = 'USDT'`,
        [session.userId]
      );
      const w = walletRes.rows[0] ?? {
        available_balance: "0",
        invested_balance: "0",
        restricted_balance: "0",
        roi_balance: "0",
        referral_balance: "0",
      };

      const schemaRes = await client.query<{
        has_payouts: boolean;
        has_otps: boolean;
        has_bscscan_col: boolean;
      }>(
        `SELECT
          (to_regclass('public.bep20_withdrawal_payouts') IS NOT NULL) AS has_payouts,
          (to_regclass('public.withdrawal_otps') IS NOT NULL) AS has_otps,
          EXISTS (
            SELECT 1
            FROM pg_attribute
            WHERE attrelid = to_regclass('public.wallet_addresses')
              AND attname = 'bscscan_verified'
              AND NOT attisdropped
          ) AS has_bscscan_col`
      );
      const schemaFlags = schemaRes.rows[0];
      const hasMigration0015 = Boolean(
        schemaFlags?.has_payouts && schemaFlags?.has_otps && schemaFlags?.has_bscscan_col
      );
      const migrationPending = !hasMigration0015;
      let withdrawals: Array<Record<string, unknown>> = [];
      let allowlistedAddresses: Array<Record<string, unknown>> = [];

      if (hasMigration0015) {
        const wdRes = await client.query<{
          id: string;
          network: string;
          amount: string;
          fee_amount: string;
          net_amount: string;
          destination_address: string;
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
          block_number: string | null;
          confirmations: number | null;
          required_confirmations: number | null;
          payout_status: string | null;
          error_log: string | null;
          last_checked_at: string | null;
          bscscan_verified_at: string | null;
          completed_at: string | null;
        }>(
          `SELECT
            w.id, w.network, w.amount::text, w.fee_amount::text, w.net_amount::text,
            w.destination_address, w.status, w.rejection_reason, w.tx_hash, w.created_at::text,
            p.id AS payout_id, p.relay_address, p.relay_derivation_path,
            p.master_tx_hash, p.gas_tx_hash, p.gas_bnb_sent::text, p.user_tx_hash,
            p.block_number::text, p.confirmations, p.required_confirmations,
            p.status AS payout_status, p.error_log, p.last_checked_at::text,
            p.bscscan_verified_at::text, p.completed_at::text
           FROM public.crypto_withdrawals w
           LEFT JOIN public.bep20_withdrawal_payouts p ON p.withdrawal_id = w.id
           WHERE w.user_id = $1
           ORDER BY w.created_at DESC
           LIMIT 50`,
          [session.userId]
        );

        withdrawals = wdRes.rows.map((r) => {
          const finalHash = r.user_tx_hash || r.tx_hash;
          return {
            id: r.id,
            network: r.network,
            amount: r.amount,
            fee_amount: r.fee_amount,
            net_amount: r.net_amount,
            destination_address: r.destination_address,
            destinationExplorerUrl: getBscScanAddressUrl(r.destination_address),
            status: r.status,
            rejection_reason: r.rejection_reason,
            tx_hash: finalHash,
            explorerTxUrl: finalHash ? getBscScanTxUrl(finalHash) : null,
            created_at: r.created_at,
            payout: r.payout_id
              ? {
                  id: r.payout_id,
                  withdrawalId: r.id,
                  destinationAddress: r.destination_address,
                  amountUsdt: r.net_amount,
                  relayAddress: r.relay_address,
                  relayDerivationPath: r.relay_derivation_path,
                  relayExplorerUrl: r.relay_address ? getBscScanAddressUrl(r.relay_address) : null,
                  masterTxHash: r.master_tx_hash,
                  masterTxExplorerUrl: r.master_tx_hash ? getBscScanTxUrl(r.master_tx_hash) : null,
                  gasTxHash: r.gas_tx_hash,
                  gasTxExplorerUrl: r.gas_tx_hash ? getBscScanTxUrl(r.gas_tx_hash) : null,
                  gasBnbSent: r.gas_bnb_sent,
                  userTxHash: r.user_tx_hash,
                  userTxExplorerUrl: r.user_tx_hash ? getBscScanTxUrl(r.user_tx_hash) : null,
                  blockNumber: r.block_number ? Number(r.block_number) : null,
                  confirmations: r.confirmations ?? 0,
                  requiredConfirmations: r.required_confirmations ?? 15,
                  status: r.payout_status,
                  withdrawalStatus: r.status,
                  errorLog: r.error_log,
                  lastCheckedAt: r.last_checked_at,
                  bscscanVerifiedAt: r.bscscan_verified_at,
                  completedAt: r.completed_at,
                }
              : null,
          };
        });

        const allowRes = await client.query<{
          id: string;
          network: string;
          address: string;
          label: string | null;
          cooling_off_until: string | null;
          bscscan_verified: boolean;
          bscscan_verified_at: string | null;
          bscscan_verification_tier: string | null;
          bscscan_proof: Record<string, unknown> | null;
        }>(
          `SELECT id, network, address, label, cooling_off_until::text,
                  bscscan_verified, bscscan_verified_at::text,
                  bscscan_verification_tier, bscscan_proof
           FROM public.wallet_addresses
           WHERE user_id = $1
             AND network = 'BEP20'
             AND address_purpose = 'withdrawal_allowlist'
             AND is_active = TRUE
           ORDER BY created_at DESC`,
          [session.userId]
        );
        allowlistedAddresses = allowRes.rows.map((a) => ({
          ...a,
          explorerUrl: getBscScanAddressUrl(a.address),
        }));
      } else {
        // Safe fallback before migration 0015 is applied — never aborts PG transaction!
        const wdRes = await client.query<{
          id: string;
          network: string;
          amount: string;
          fee_amount: string;
          net_amount: string;
          destination_address: string;
          status: string;
          rejection_reason: string | null;
          tx_hash: string | null;
          created_at: string;
        }>(
          `SELECT id, network, amount::text, fee_amount::text, net_amount::text,
                  destination_address, status, rejection_reason, tx_hash, created_at::text
           FROM public.crypto_withdrawals
           WHERE user_id = $1
           ORDER BY created_at DESC
           LIMIT 50`,
          [session.userId]
        );
        withdrawals = wdRes.rows.map((r) => ({
          ...r,
          destinationExplorerUrl: getBscScanAddressUrl(r.destination_address),
          explorerTxUrl: r.tx_hash ? getBscScanTxUrl(r.tx_hash) : null,
          payout: null,
        }));

        const allowRes = await client.query<{
          id: string;
          network: string;
          address: string;
          label: string | null;
          cooling_off_until: string | null;
        }>(
          `SELECT id, network, address, label, cooling_off_until::text
           FROM public.wallet_addresses
           WHERE user_id = $1
             AND network = 'BEP20'
             AND address_purpose = 'withdrawal_allowlist'
             AND is_active = TRUE
           ORDER BY created_at DESC`,
          [session.userId]
        );
        allowlistedAddresses = allowRes.rows.map((a) => ({
          ...a,
          bscscan_verified: false,
          bscscan_verified_at: null,
          bscscan_verification_tier: null,
          bscscan_proof: {},
          explorerUrl: getBscScanAddressUrl(a.address),
        }));
      }

      const limitsRes = await client.query<{ setting_value: Record<string, unknown> }>(
        `SELECT setting_value FROM public.platform_settings WHERE setting_key = 'withdrawals.limits' AND is_public = TRUE`
      );

      return {
        balances: {
          roiBalance: w.roi_balance,
          referralBalance: w.referral_balance,
          totalWithdrawable: add(w.roi_balance, w.referral_balance).toString(),
          availableBalance: w.available_balance,
          investedBalance: w.invested_balance,
          restrictedBalance: w.restricted_balance,
        },
        withdrawals,
        allowlistedAddresses,
        limits: limitsRes.rows[0]?.setting_value ?? {},
        gateway: {
          migrationPending,
          autoWithdrawalEnabled: env.BEP20_AUTO_WITHDRAWAL_ENABLED,
          masterSignerConfigured: signerInfo.configured,
          hdConfigured: Boolean(env.HD_WALLET_MNEMONIC?.trim()),
          pollIntervalSeconds: 10,
          requiredConfirmations: env.BSC_REQUIRED_CONFIRMATIONS || 15,
        },
      };
    });

    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

const withdrawSchema = z.object({
  network: z.literal("BEP20", {
    message:
      "Only USDT (BEP20 / BNB Smart Chain) withdrawals are supported. TRC20 is not allowed.",
  }),
  amount: z.string().trim().regex(/^\d+(\.\d+)?$/),
  destinationAddress: z.string().trim().min(20).max(128),
  sourceWallet: z.enum(["roi", "referral"]),
  otpId: z.string().uuid("Request an email verification OTP before submitting your withdrawal."),
  otpCode: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit OTP code sent to your email."),
  beneficiaryLabel: z.string().trim().max(60).optional(),
});

export async function POST(req: NextRequest) {
  const blocked = enforceApiSecurity(req, {
    rateLimitKey: "withdrawals:create",
    maxRequests: 10,
  });
  if (blocked) return blocked;

  try {
    const session = await requireSession();
    await ensureWithdrawalMigration0015();
    const body = await req.json();
    const parsed = withdrawSchema.parse(body);

    try {
      const res = await submitVerifiedOtpBep20Withdrawal({
        userId: session.userId,
        sourceWallet: parsed.sourceWallet,
        amount: parsed.amount,
        destinationAddress: parsed.destinationAddress,
        otpId: parsed.otpId,
        otpCode: parsed.otpCode,
        beneficiaryLabel: parsed.beneficiaryLabel,
      });
      return NextResponse.json(res, { status: 201 });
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
