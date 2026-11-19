import { withPublicContext } from "@/lib/db/pool";

export interface PublicProductSummary {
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
}

export interface PublicNetworkConfig {
  BEP20: {
    enabled: boolean;
    name: string;
    chainId: number;
    contract: string;
    requiredConfirmations: number;
    decimals: number;
  };
  TRC20: {
    enabled: boolean;
    name: string;
    contract: string;
    requiredConfirmations: number;
    decimals: number;
  };
}

export async function getPublicSiteData() {
  return withPublicContext(async (client) => {
    // Strictly returns ONLY active, legally + financially + funding-model approved products
    const productsRes = await client.query<PublicProductSummary>(
      `SELECT
        id, code, name, description, currency,
        minimum_investment::text, maximum_investment::text,
        duration_days, distribution_frequency,
        approved_return_methodology, risk_classification,
        principal_repayment_policy, disclosure_document_title,
        disclosure_document_text
       FROM public.investment_products
       WHERE status = 'active'
         AND is_active = TRUE
         AND legal_approved = TRUE
         AND financial_approved = TRUE
         AND funding_model_approved = TRUE
       ORDER BY created_at DESC`
    );

    const networkRes = await client.query<{ setting_value: PublicNetworkConfig }>(
      `SELECT setting_value FROM public.platform_settings
       WHERE setting_key = 'networks.usdt' AND is_public = TRUE`
    );

    const referralStatusRes = await client.query<{
      level: number;
      approved_percentage: string;
    }>(
      `SELECT level, approved_percentage::text
       FROM public.referral_levels
       WHERE is_active = TRUE
       ORDER BY level ASC`
    );

    return {
      approvedProducts: productsRes.rows,
      networks: networkRes.rows[0]?.setting_value ?? null,
      referralProgramActive: referralStatusRes.rows.length > 0,
      activeReferralLevels: referralStatusRes.rows,
    };
  });
}
