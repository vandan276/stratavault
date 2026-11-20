import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { withUserContext } from "@/lib/db/pool";
import { settleDueDailyRoiDistributions } from "@/lib/investments/service";
import { add, d, formatUsdt } from "@/lib/math/decimal";
import { handleApiError } from "@/lib/security/http";

export async function GET() {
  try {
    const session = await requireSession();
    try {
      await settleDueDailyRoiDistributions({ userId: session.userId });
    } catch (err) {
      console.error("[api/wallet] Daily ROI catch-up check failed:", err);
    }

    const data = await withUserContext(session.userId, session.primaryRole, async (client) => {
      const walletRes = await client.query<{
        currency: string;
        available_balance: string;
        pending_balance: string;
        restricted_balance: string;
        invested_balance: string;
        approved_distributions_total: string;
        roi_balance: string;
        referral_balance: string;
      }>(
        `SELECT currency, available_balance::text, pending_balance::text,
                restricted_balance::text, invested_balance::text,
                approved_distributions_total::text,
                roi_balance::text, referral_balance::text
         FROM public.wallets WHERE user_id = $1 AND currency = 'USDT'`,
        [session.userId]
      );
      const w = walletRes.rows[0] ?? {
        currency: "USDT",
        available_balance: "0",
        pending_balance: "0",
        restricted_balance: "0",
        invested_balance: "0",
        approved_distributions_total: "0",
        roi_balance: "0",
        referral_balance: "0",
      };

      const total = add(
        add(
          add(w.available_balance, w.pending_balance),
          add(w.restricted_balance, w.invested_balance)
        ),
        add(w.roi_balance, w.referral_balance)
      );

      const entriesRes = await client.query<{
        id: string;
        transaction_id: string;
        reference_id: string;
        transaction_type: string;
        entry_type: string;
        amount: string;
        account_category: string;
        description: string;
        status: string;
        created_at: string;
      }>(
        `SELECT
          le.id,
          lt.id AS transaction_id,
          lt.reference_id,
          lt.transaction_type,
          le.entry_type,
          le.amount::text,
          la.account_category,
          lt.description,
          lt.status,
          lt.created_at::text
         FROM public.ledger_entries le
         JOIN public.ledger_transactions lt ON lt.id = le.transaction_id
         JOIN public.ledger_accounts la ON la.id = le.account_id
         WHERE le.user_id = $1
         ORDER BY le.created_at DESC
         LIMIT 50`,
        [session.userId]
      );

      return {
        wallet: {
          currency: w.currency,
          totalBalance: formatUsdt(total, 4),
          availableBalance: formatUsdt(w.available_balance, 4),
          pendingBalance: formatUsdt(w.pending_balance, 4),
          restrictedBalance: formatUsdt(w.restricted_balance, 4),
          investedBalance: formatUsdt(w.invested_balance, 4),
          approvedDistributions: formatUsdt(w.approved_distributions_total, 4),
          roiBalance: formatUsdt(w.roi_balance, 4),
          referralBalance: formatUsdt(w.referral_balance, 4),
          rawAvailable: d(w.available_balance).toFixed(8),
        },
        ledgerEntries: entriesRes.rows,
      };
    });

    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}
