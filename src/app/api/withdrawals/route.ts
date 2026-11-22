import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { withUserContext } from "@/lib/db/pool";
import { settleDueDailyRoiDistributions } from "@/lib/investments/service";
import { add } from "@/lib/math/decimal";
import { submitWithdrawalRequest } from "@/lib/withdrawals/service";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

export async function GET() {
  try {
    const session = await requireSession();
    try {
      await settleDueDailyRoiDistributions({ userId: session.userId });
    } catch (err) {
      console.error("[api/withdrawals] Daily ROI catch-up check failed:", err);
    }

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
        withdrawals: wdRes.rows,
        allowlistedAddresses: allowRes.rows,
        limits: limitsRes.rows[0]?.setting_value ?? {},
      };
    });

    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

const withdrawSchema = z.object({
  network: z.literal("BEP20", {
    message: "Only USDT (BEP20 / BNB Smart Chain) withdrawals are supported. TRC20 is not allowed.",
  }),
  amount: z.string().trim().regex(/^\d+(\.\d+)?$/),
  destinationAddress: z.string().trim().min(20).max(128),
  totpCode: z.string().trim().optional(),
  sourceWallet: z.enum(["available", "roi", "referral"]).optional(),
});

export async function POST(req: NextRequest) {
  const blocked = enforceApiSecurity(req, { rateLimitKey: "withdrawals:create", maxRequests: 10 });
  if (blocked) return blocked;

  try {
    const session = await requireSession();
    const body = await req.json();
    const parsed = withdrawSchema.parse(body);

    const res = await submitWithdrawalRequest({
      userId: session.userId,
      ...parsed,
    });
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
