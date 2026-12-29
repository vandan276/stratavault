import { withUserContext } from "@/lib/db/pool";
import { settleDueDailyRoiDistributions } from "@/lib/investments/service";
import { add, d, formatUsdt } from "@/lib/math/decimal";

export async function getUserDashboardData(userId: string, role: string) {
  try {
    await settleDueDailyRoiDistributions({ userId });
  } catch (err) {
    console.error("[dashboard] Daily ROI catch-up check failed:", err);
  }

  return withUserContext(userId, role, async (client) => {
    const walletRes = await client.query<{
      available_balance: string;
      pending_balance: string;
      restricted_balance: string;
      invested_balance: string;
      approved_distributions_total: string;
      roi_balance: string;
      referral_balance: string;
    }>(
      `SELECT available_balance::text, pending_balance::text,
              restricted_balance::text, invested_balance::text,
              approved_distributions_total::text,
              roi_balance::text, referral_balance::text
       FROM public.wallets WHERE user_id = $1 AND currency = 'USDT'`,
      [userId]
    );
    const w = walletRes.rows[0] ?? {
      available_balance: "0",
      pending_balance: "0",
      restricted_balance: "0",
      invested_balance: "0",
      approved_distributions_total: "0",
      roi_balance: "0",
      referral_balance: "0",
    };

    const totalDepositsRes = await client.query<{ total: string }>(
      `SELECT COALESCE(SUM(received_amount), 0)::text AS total
       FROM public.crypto_deposits
       WHERE user_id = $1 AND status = 'Credited'`,
      [userId]
    );

    const totalWithdrawalsRes = await client.query<{ total: string }>(
      `SELECT COALESCE(SUM(amount), 0)::text AS total
       FROM public.crypto_withdrawals
       WHERE user_id = $1 AND status = 'Completed'`,
      [userId]
    );

    const activeInvestmentsRes = await client.query<{ total: string; cnt: string }>(
      `SELECT COALESCE(SUM(principal_amount), 0)::text AS total, COUNT(*)::text AS cnt
       FROM public.investment_positions
       WHERE user_id = $1 AND status = 'active'`,
      [userId]
    );

    const pendingTxRes = await client.query<{ cnt: string }>(
      `SELECT (
        (SELECT COUNT(*) FROM public.crypto_deposits WHERE user_id = $1 AND status IN ('Awaiting Payment', 'Detected', 'Confirming', 'Confirmed', 'Under Review'))
        +
        (SELECT COUNT(*) FROM public.crypto_withdrawals WHERE user_id = $1 AND status IN ('Pending', 'Under Review', 'Approved', 'Processing'))
      )::text AS cnt`,
      [userId]
    );

    const referralRewardsRes = await client.query<{ total: string }>(
      `SELECT COALESCE(SUM(reward_amount), 0)::text AS total
       FROM public.referral_rewards
       WHERE beneficiary_user_id = $1 AND status IN ('approved', 'credited')`,
      [userId]
    );

    const recentLedgerRes = await client.query<{
      id: string;
      reference_id: string;
      transaction_type: string;
      amount: string;
      currency: string;
      status: string;
      description: string;
      created_at: string;
    }>(
      `SELECT id, reference_id, transaction_type, amount::text, currency,
              status, description, created_at::text
       FROM public.ledger_transactions
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 12`,
      [userId]
    );

    const distributionsRes = await client.query<{
      id: string;
      position_id: string;
      amount: string;
      funding_source_reference: string;
      status: string;
      posted_at: string;
    }>(
      `SELECT id, position_id, amount::text, funding_source_reference, status, posted_at::text
       FROM public.distributions
       WHERE user_id = $1
       ORDER BY posted_at DESC
       LIMIT 12`,
      [userId]
    );

    const positionsRes = await client.query<{
      id: string;
      product_name: string;
      principal_amount: string;
      approved_rate_percent: string;
      total_distributions_paid: string;
      status: string;
      started_at: string;
      maturity_at: string;
    }>(
      `SELECT p.id, pr.name AS product_name, p.principal_amount::text,
              p.approved_rate_percent::text, p.total_distributions_paid::text,
              p.status, p.started_at::text, p.maturity_at::text
       FROM public.investment_positions p
       JOIN public.investment_products pr ON pr.id = p.product_id
       WHERE p.user_id = $1
       ORDER BY p.created_at DESC
       LIMIT 10`,
      [userId]
    );

    // Chart Series: Deposit, Withdrawal, Distribution & Portfolio History by Day (last 30 days)
    const chartRes = await client.query<{
      day: string;
      deposits: string;
      withdrawals: string;
      distributions: string;
    }>(
      `WITH days AS (
        SELECT generate_series(
          date_trunc('day', NOW() - INTERVAL '13 days'),
          date_trunc('day', NOW()),
          INTERVAL '1 day'
        ) AS day
      )
      SELECT
        to_char(days.day, 'Mon DD') AS day,
        COALESCE((
          SELECT SUM(received_amount) FROM public.crypto_deposits
          WHERE user_id = $1 AND status = 'Credited'
            AND date_trunc('day', COALESCE(credited_at, created_at)) = days.day
        ), 0)::text AS deposits,
        COALESCE((
          SELECT SUM(amount) FROM public.crypto_withdrawals
          WHERE user_id = $1 AND status = 'Completed'
            AND date_trunc('day', COALESCE(completed_at, created_at)) = days.day
        ), 0)::text AS withdrawals,
        COALESCE((
          SELECT SUM(amount) FROM public.distributions
          WHERE user_id = $1 AND status = 'posted'
            AND date_trunc('day', posted_at) = days.day
        ), 0)::text AS distributions
      FROM days
      ORDER BY days.day ASC`,
      [userId]
    );

    const activeInvestmentTotal = activeInvestmentsRes.rows[0]?.total ?? "0";
    const totalWalletBalance = add(
      add(w.available_balance, activeInvestmentTotal),
      add(w.roi_balance, w.referral_balance)
    );

    return {
      metrics: {
        totalDeposits: formatUsdt(totalDepositsRes.rows[0]?.total ?? "0"),
        totalWithdrawals: formatUsdt(totalWithdrawalsRes.rows[0]?.total ?? "0"),
        activeInvestmentValue: formatUsdt(activeInvestmentsRes.rows[0]?.total ?? "0"),
        activePositionsCount: Number(activeInvestmentsRes.rows[0]?.cnt ?? "0"),
        approvedDistributions: formatUsdt(w.approved_distributions_total),
        roiWalletBalance: formatUsdt(w.roi_balance),
        referralWalletBalance: formatUsdt(w.referral_balance),
        availableWalletBalance: formatUsdt(w.available_balance),
        pendingBalance: formatUsdt(w.pending_balance),
        restrictedBalance: formatUsdt(w.restricted_balance),
        totalWalletBalance: formatUsdt(totalWalletBalance),
        pendingTransactionsCount: Number(pendingTxRes.rows[0]?.cnt ?? "0"),
        eligibleReferralRewards: formatUsdt(referralRewardsRes.rows[0]?.total ?? "0"),
      },
      rawBalances: {
        available: d(w.available_balance).toFixed(4),
        pending: d(w.pending_balance).toFixed(4),
        restricted: d(w.restricted_balance).toFixed(4),
        invested: d(w.invested_balance).toFixed(4),
      },
      recentTransactions: recentLedgerRes.rows,
      distributions: distributionsRes.rows,
      positions: positionsRes.rows,
      chartSeries: chartRes.rows.map((r) => ({
        day: r.day,
        deposits: Number(d(r.deposits).toFixed(2)),
        withdrawals: Number(d(r.withdrawals).toFixed(2)),
        distributions: Number(d(r.distributions).toFixed(2)),
        investmentValue: Number(d(activeInvestmentsRes.rows[0]?.total ?? "0").toFixed(2)),
      })),
    };
  });
}
