import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { withUserContext } from "@/lib/db/pool";
import { handleApiError } from "@/lib/security/http";

export async function GET() {
  try {
    const session = await requireSession();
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
        amount: string;
        funding_source_reference: string;
        status: string;
        posted_at: string;
      }>(
        `SELECT id, position_id, amount::text, funding_source_reference, status, posted_at::text
         FROM public.distributions
         WHERE user_id = $1
         ORDER BY posted_at DESC
         LIMIT 50`,
        [session.userId]
      );

      return {
        approvedProducts: productsRes.rows,
        applications: appsRes.rows,
        positions: posRes.rows,
        distributions: distRes.rows,
      };
    });

    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}
