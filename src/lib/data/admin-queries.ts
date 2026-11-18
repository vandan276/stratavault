import { withSystemContext } from "@/lib/db/pool";
import { d, formatUsdt } from "@/lib/math/decimal";

export async function getAdminOverviewMetrics() {
  return withSystemContext(async (client) => {
    const res = await client.query<{
      total_users: string;
      verified_users: string;
      pending_kyc: string;
      total_deposits: string;
      total_withdrawals: string;
      pending_withdrawals: string;
      active_positions: string;
      active_positions_value: string;
      outstanding_obligations: string;
      pending_transactions: string;
      referral_rewards: string;
      open_alerts: string;
    }>(
      `SELECT
        (SELECT COUNT(*) FROM public.users)::text AS total_users,
        (SELECT COUNT(*) FROM public.user_profiles WHERE kyc_status = 'verified')::text AS verified_users,
        (SELECT COUNT(*) FROM public.user_kyc WHERE status IN ('pending', 'under_review'))::text AS pending_kyc,
        (SELECT COALESCE(SUM(received_amount), 0) FROM public.crypto_deposits WHERE status = 'Credited')::text AS total_deposits,
        (SELECT COALESCE(SUM(amount), 0) FROM public.crypto_withdrawals WHERE status = 'Completed')::text AS total_withdrawals,
        (SELECT COUNT(*) FROM public.crypto_withdrawals WHERE status IN ('Pending', 'Under Review', 'Approved'))::text AS pending_withdrawals,
        (SELECT COUNT(*) FROM public.investment_positions WHERE status = 'active')::text AS active_positions,
        (SELECT COALESCE(SUM(principal_amount), 0) FROM public.investment_positions WHERE status = 'active')::text AS active_positions_value,
        (SELECT COALESCE(SUM(available_balance + pending_balance + restricted_balance + invested_balance), 0) FROM public.wallets WHERE currency = 'USDT')::text AS outstanding_obligations,
        (
          (SELECT COUNT(*) FROM public.crypto_deposits WHERE status IN ('Awaiting Payment', 'Detected', 'Confirming', 'Confirmed', 'Under Review'))
          +
          (SELECT COUNT(*) FROM public.crypto_withdrawals WHERE status IN ('Pending', 'Under Review', 'Approved', 'Processing'))
        )::text AS pending_transactions,
        (SELECT COALESCE(SUM(reward_amount), 0) FROM public.referral_rewards WHERE status IN ('approved', 'credited'))::text AS referral_rewards,
        (SELECT COUNT(*) FROM public.compliance_alerts WHERE status IN ('open', 'investigating', 'escalated_sar'))::text AS open_alerts`
    );

    const feeRes = await client.query<{ bal: string }>(
      `SELECT COALESCE(SUM(CASE WHEN le.entry_type = 'CREDIT' THEN le.amount ELSE -le.amount END), 0)::text AS bal
       FROM public.ledger_accounts la
       LEFT JOIN public.ledger_entries le ON le.account_id = la.id
       WHERE la.account_code = 'SYS:FEE_REVENUE:USDT'`
    );

    const recentActionsRes = await client.query<{
      id: string;
      admin_email: string;
      action_type: string;
      target_type: string;
      target_id: string;
      reason: string | null;
      created_at: string;
    }>(
      `SELECT aa.id, u.email AS admin_email, aa.action_type, aa.target_type,
              aa.target_id, aa.reason, aa.created_at::text
       FROM public.admin_actions aa
       JOIN public.users u ON u.id = aa.admin_user_id
       ORDER BY aa.created_at DESC
       LIMIT 15`
    );

    const row = res.rows[0]!;
    return {
      cards: {
        totalRegisteredUsers: Number(row.total_users),
        verifiedUsers: Number(row.verified_users),
        pendingKyc: Number(row.pending_kyc),
        totalDeposits: formatUsdt(row.total_deposits),
        totalWithdrawals: formatUsdt(row.total_withdrawals),
        pendingWithdrawals: Number(row.pending_withdrawals),
        activeInvestmentPositions: Number(row.active_positions),
        activeInvestmentValue: formatUsdt(row.active_positions_value),
        outstandingFinancialObligations: formatUsdt(row.outstanding_obligations),
        pendingTransactions: Number(row.pending_transactions),
        referralRewards: formatUsdt(row.referral_rewards),
        platformRevenue: formatUsdt(d(feeRes.rows[0]?.bal ?? "0")),
        complianceAlerts: Number(row.open_alerts),
      },
      recentAdminActions: recentActionsRes.rows,
    };
  });
}
