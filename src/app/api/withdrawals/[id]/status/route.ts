import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { AppError, handleApiError } from "@/lib/security/http";
import {
  checkBep20WithdrawalOnChain,
  getWithdrawalPayoutView,
  toClientSafePayoutView,
} from "@/lib/bep20-gateway/withdrawal-payout";
import { withUserContext } from "@/lib/db/pool";
import { add } from "@/lib/math/decimal";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Live 10-second BscScan / BSC Mainnet withdrawal completion polling endpoint.
 * Advances any pending hop, verifies Hop-2 confirmations on-chain, and atomically settles on finality.
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession();
    const { id } = await context.params;

    if (!/^[0-9a-f-]{36}$/i.test(id)) {
      throw new AppError("Invalid withdrawal ID.", 400, "INVALID_WITHDRAWAL_ID");
    }

    // Verify ownership first
    const owned = await getWithdrawalPayoutView(id, session.userId);
    if (!owned) {
      throw new AppError("Withdrawal payout record not found.", 404, "PAYOUT_NOT_FOUND");
    }

    const payout = await checkBep20WithdrawalOnChain(id);

    const balances = await withUserContext(session.userId, session.primaryRole, async (client) => {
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
      return {
        roiBalance: w.roi_balance,
        referralBalance: w.referral_balance,
        totalWithdrawable: add(w.roi_balance, w.referral_balance).toString(),
        availableBalance: w.available_balance,
        investedBalance: w.invested_balance,
        restrictedBalance: w.restricted_balance,
      };
    });

    return NextResponse.json({
      payout: payout ? toClientSafePayoutView(payout) : null,
      balances,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
