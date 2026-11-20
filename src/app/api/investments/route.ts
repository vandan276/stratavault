import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { withUserContext } from "@/lib/db/pool";
import { settleDueDailyRoiDistributions } from "@/lib/investments/service";
import { handleApiError } from "@/lib/security/http";

export async function GET() {
  try {
    const session = await requireSession();
    try {
      await settleDueDailyRoiDistributions({ userId: session.userId });
    } catch (err) {
      console.error("[api/investments] Daily ROI catch-up check failed:", err);
    }

    const data = await withUserContext(session.userId, session.primaryRole, async (client) => {
      const productsRes = await client.query<{
        id: string;
        code: string;
        name: string;
        description: string;
        currency: string;
        minimum_investment: string;
        maximum_investment: string;
        duration_days: number;
        distribution_frequency: string;
        approved_return_methodology: string;
        risk_classification: string;
        principal_repayment_policy: string;
        disclosure_document_title: string;
        disclosure_document_text: string;
      }>(
        `SELECT id, code, name, description, currency,
                minimum_investment::text, maximum_investment::text,
                duration_days, distribution_frequency, approved_return_methodology,
                risk_classification, principal_repayment_policy,
                disclosure_document_title, disclosure_document_text
         FROM public.investment_products
         WHERE status = 'active'
           AND is_active = TRUE
           AND legal_approved = TRUE
           AND financial_approved = TRUE
           AND funding_model_approved = TRUE
         ORDER BY created_at DESC`
      );

      const appsRes = await client.query<{
        id: string;
        product_name: string;
        amount: string;
        status: string;
        rejection_reason: string | null;
        created_at: string;
      }>(
        `SELECT a.id, p.name AS product_name, a.amount::text, a.status,
                a.rejection_reason, a.created_at::text
         FROM public.investment_applications a
         JOIN public.investment_products p ON p.id = a.product_id
         WHERE a.user_id = $1
         ORDER BY a.created_at DESC
         LIMIT 50`,
        [session.userId]
      );

      const posRes = await client.query<{
        id: string;
        product_name: string;
        principal_amount: string;
        approved_rate_percent: string;
        total_distributions_paid: string;
        status: string;
        started_at: string;
        maturity_at: string;
        principal_returned: boolean;
      }>(
        `SELECT pos.id, p.name AS product_name, pos.principal_amount::text,
                pos.approved_rate_percent::text, pos.total_distributions_paid::text,
                pos.status, pos.started_at::text, pos.maturity_at::text, pos.principal_returned
         FROM public.investment_positions pos
         JOIN public.investment_products p ON p.id = pos.product_id
         WHERE pos.user_id = $1
         ORDER BY pos.created_at DESC
         LIMIT 50`,
        [session.userId]
      );

      const distRes = await client.query<{
        id: string;
        position_id: string;
        product_name: string;
        period_number: number | null;
        scheduled_date: string | null;
        amount: string;
        funding_source_reference: string;
        status: string;
        posted_at: string;
      }>(
        `SELECT d.id, d.position_id, p.name AS product_name,
                s.period_number, s.scheduled_date::text,
                d.amount::text, d.funding_source_reference, d.status, d.posted_at::text
         FROM public.distributions d
         JOIN public.investment_positions pos ON pos.id = d.position_id
         JOIN public.investment_products p ON p.id = pos.product_id
         LEFT JOIN public.investment_schedules s ON s.id = d.schedule_id
         WHERE d.user_id = $1
         ORDER BY d.posted_at DESC
         LIMIT 50`,
        [session.userId]
      );

      const walletRes = await client.query<{
        roi_balance: string;
        approved_distributions_total: string;
      }>(
        `SELECT roi_balance::text, approved_distributions_total::text
         FROM public.wallets
         WHERE user_id = $1 AND currency = 'USDT'`,
        [session.userId]
      );

      const todayProfitRes = await client.query<{ today_profit: string }>(
        `SELECT COALESCE(SUM(d.amount), 0)::text AS today_profit
         FROM public.distributions d
         LEFT JOIN public.investment_schedules s ON s.id = d.schedule_id
         WHERE d.user_id = $1
           AND d.status = 'posted'
           AND COALESCE(
                 (s.scheduled_date AT TIME ZONE 'UTC')::date,
                 (d.posted_at AT TIME ZONE 'Asia/Kolkata')::date
               ) = (NOW() AT TIME ZONE 'Asia/Kolkata')::date`,
        [session.userId]
      );

      const nextSchedRes = await client.query<{
        scheduled_date: string;
        total_amount: string;
      }>(
        `SELECT (s.scheduled_date AT TIME ZONE 'UTC')::date::text AS scheduled_date,
                COALESCE(SUM(s.scheduled_amount), 0)::text AS total_amount
         FROM public.investment_schedules s
         JOIN public.investment_positions pos ON pos.id = s.position_id
         WHERE pos.user_id = $1
           AND pos.status = 'active'
           AND s.status = 'scheduled'
         GROUP BY (s.scheduled_date AT TIME ZONE 'UTC')::date
         ORDER BY (s.scheduled_date AT TIME ZONE 'UTC')::date ASC
         LIMIT 1`,
        [session.userId]
      );

      return {
        approvedProducts: productsRes.rows,
        applications: appsRes.rows,
        positions: posRes.rows,
        distributions: distRes.rows,
        roiSummary: {
          roiWalletBalance: walletRes.rows[0]?.roi_balance ?? "0",
          totalProfitPaid: walletRes.rows[0]?.approved_distributions_total ?? "0",
          todayProfit: todayProfitRes.rows[0]?.today_profit ?? "0",
          nextPayoutDate: nextSchedRes.rows[0]?.scheduled_date ?? null,
          nextPayoutAmount: nextSchedRes.rows[0]?.total_amount ?? "0",
        },
      };
    });

    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}
