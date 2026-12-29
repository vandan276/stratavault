import type { PoolClient } from "pg";

export const PAYOUT_FILTERS = ["all", "withdrawn", "pending", "interest"] as const;
export type PayoutFilter = (typeof PAYOUT_FILTERS)[number];

const SORT_SQL = {
  withdrawn: "withdrawn DESC",
  interest: "interest DESC",
  pending: "pending DESC",
  recent: "last_withdrawal_at DESC NULLS LAST",
} as const;
export type PayoutSort = keyof typeof SORT_SQL;
export const PAYOUT_SORTS = Object.keys(SORT_SQL) as PayoutSort[];

const FILTER_SQL: Record<PayoutFilter, string> = {
  all: "(withdrawn > 0 OR pending > 0 OR interest > 0)",
  withdrawn: "withdrawn > 0",
  pending: "pending > 0",
  interest: "interest > 0",
};

export interface UserPayoutRow {
  user_id: string;
  member_id: string;
  full_name: string;
  email: string;
  invested: string;
  interest: string;
  interest_payments: number;
  withdrawn: string;
  withdrawn_interest: string;
  withdrawn_referral: string;
  withdrawn_main: string;
  withdrawal_count: number;
  pending: string;
  roi_balance: string;
  last_withdrawal_at: string | null;
}

export interface UserPayoutTotals {
  users: number;
  interest: string;
  withdrawn: string;
  pending: string;
}

/**
 * One row per user. $1 is a search pattern, or NULL for everyone.
 *  - withdrawn: completed withdrawals only, as deducted from the wallet (before any fee)
 *  - pending:   requested but not yet paid; rejected and failed requests are excluded
 *  - interest:  posted plan interest. A ledger reversal leaves distributions.status as
 *               'posted', so the ledger transaction's own status is checked as well.
 */
const BASE_CTE = `
  WITH wd AS (
    SELECT user_id,
      SUM(amount) FILTER (WHERE status = 'Completed') AS withdrawn,
      SUM(amount) FILTER (WHERE status = 'Completed' AND source_wallet = 'roi') AS withdrawn_interest,
      SUM(amount) FILTER (WHERE status = 'Completed' AND source_wallet = 'referral') AS withdrawn_referral,
      SUM(amount) FILTER (WHERE status = 'Completed' AND source_wallet = 'available') AS withdrawn_main,
      COUNT(*) FILTER (WHERE status = 'Completed')::int AS withdrawal_count,
      SUM(amount) FILTER (WHERE status IN ('Pending', 'Under Review', 'Approved', 'Processing')) AS pending,
      MAX(COALESCE(completed_at, updated_at)) FILTER (WHERE status = 'Completed') AS last_withdrawal_at
    FROM public.crypto_withdrawals
    WHERE currency = 'USDT'
    GROUP BY user_id
  ),
  dist AS (
    SELECT dd.user_id, SUM(dd.amount) AS interest, COUNT(*)::int AS interest_payments
    FROM public.distributions dd
    JOIN public.ledger_transactions lt ON lt.id = dd.ledger_transaction_id
    WHERE dd.currency = 'USDT' AND dd.status = 'posted' AND lt.status <> 'reversed'
    GROUP BY dd.user_id
  ),
  payouts AS (
    SELECT u.id AS user_id, u.member_id, COALESCE(p.full_name, '') AS full_name, u.email,
      COALESCE(w.invested_balance, 0) AS invested,
      COALESCE(w.roi_balance, 0) AS roi_balance,
      COALESCE(dist.interest, 0) AS interest,
      COALESCE(dist.interest_payments, 0) AS interest_payments,
      COALESCE(wd.withdrawn, 0) AS withdrawn,
      COALESCE(wd.withdrawn_interest, 0) AS withdrawn_interest,
      COALESCE(wd.withdrawn_referral, 0) AS withdrawn_referral,
      COALESCE(wd.withdrawn_main, 0) AS withdrawn_main,
      COALESCE(wd.withdrawal_count, 0) AS withdrawal_count,
      COALESCE(wd.pending, 0) AS pending,
      wd.last_withdrawal_at
    FROM public.users u
    LEFT JOIN public.user_profiles p ON p.user_id = u.id
    LEFT JOIN public.wallets w ON w.user_id = u.id AND w.currency = 'USDT'
    LEFT JOIN wd ON wd.user_id = u.id
    LEFT JOIN dist ON dist.user_id = u.id
    WHERE ($1::text IS NULL OR u.member_id ILIKE $1 OR u.email ILIKE $1 OR p.full_name ILIKE $1)
  )`;

function searchPattern(query?: string): string | null {
  const q = query?.trim();
  if (!q) return null;
  return `%${q.replace(/[\\%_]/g, "\\$&")}%`;
}

export async function listUserPayouts(
  client: PoolClient,
  input: {
    query?: string;
    filter?: PayoutFilter;
    sort?: PayoutSort;
    /** Omit to return every matching user (used for the export). */
    limit?: number;
    offset?: number;
  }
): Promise<{ rows: UserPayoutRow[]; totals: UserPayoutTotals }> {
  const where = FILTER_SQL[input.filter ?? "all"];
  const orderBy = SORT_SQL[input.sort ?? "withdrawn"];
  const pattern = searchPattern(input.query);

  const totalsRes = await client.query<UserPayoutTotals>(
    `${BASE_CTE}
     SELECT COUNT(*)::int AS users,
       COALESCE(SUM(interest), 0)::text AS interest,
       COALESCE(SUM(withdrawn), 0)::text AS withdrawn,
       COALESCE(SUM(pending), 0)::text AS pending
     FROM payouts WHERE ${where}`,
    [pattern]
  );

  const rowsRes = await client.query<UserPayoutRow>(
    `${BASE_CTE}
     SELECT user_id, member_id, full_name, email, invested::text, interest::text,
       interest_payments, withdrawn::text, withdrawn_interest::text,
       withdrawn_referral::text, withdrawn_main::text, withdrawal_count,
       pending::text, roi_balance::text, last_withdrawal_at::text
     FROM payouts WHERE ${where}
     ORDER BY ${orderBy}, user_id
     LIMIT $2 OFFSET $3`,
    [pattern, input.limit ?? null, input.offset ?? 0]
  );

  return { rows: rowsRes.rows, totals: totalsRes.rows[0]! };
}

export const DETAIL_LIMIT = 200;

export interface UserWithdrawalEntry {
  id: string;
  amount: string;
  fee_amount: string;
  net_amount: string;
  source_wallet: string;
  status: string;
  destination_address: string;
  tx_hash: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface UserInterestEntry {
  id: string;
  amount: string;
  product_name: string;
  period_number: number | null;
  reversed: boolean;
  posted_at: string;
}

/** Most recent withdrawals (every status) and interest payments for one user. */
export async function getUserPayoutHistory(
  client: PoolClient,
  userId: string
): Promise<{ withdrawals: UserWithdrawalEntry[]; interest: UserInterestEntry[] }> {
  const withdrawals = await client.query<UserWithdrawalEntry>(
    `SELECT id, amount::text, fee_amount::text, net_amount::text, source_wallet, status,
            destination_address, tx_hash, created_at::text, completed_at::text
     FROM public.crypto_withdrawals
     WHERE user_id = $1 AND currency = 'USDT'
     ORDER BY created_at DESC LIMIT ${DETAIL_LIMIT}`,
    [userId]
  );
  const interest = await client.query<UserInterestEntry>(
    `SELECT dd.id, dd.amount::text, pr.name AS product_name, s.period_number,
            (dd.status = 'reversed' OR lt.status = 'reversed') AS reversed,
            dd.posted_at::text
     FROM public.distributions dd
     JOIN public.ledger_transactions lt ON lt.id = dd.ledger_transaction_id
     JOIN public.investment_positions pos ON pos.id = dd.position_id
     JOIN public.investment_products pr ON pr.id = pos.product_id
     LEFT JOIN public.investment_schedules s ON s.id = dd.schedule_id
     WHERE dd.user_id = $1 AND dd.currency = 'USDT' AND dd.status IN ('posted', 'reversed')
     ORDER BY dd.posted_at DESC LIMIT ${DETAIL_LIMIT}`,
    [userId]
  );
  return { withdrawals: withdrawals.rows, interest: interest.rows };
}
