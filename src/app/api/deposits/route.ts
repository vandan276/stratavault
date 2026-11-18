import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { withUserContext } from "@/lib/db/pool";
import {
  getConfiguredDepositNetworkInfo,
  initiateUsdtDeposit,
} from "@/lib/deposits/service";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

export async function GET() {
  try {
    const session = await requireSession();
    const data = await withUserContext(session.userId, session.primaryRole, async (client) => {
      const depositsRes = await client.query<{
        id: string;
        currency: string;
        network: string;
        expected_amount: string | null;
        received_amount: string | null;
        deposit_address: string;
        token_contract_address: string;
        tx_hash: string | null;
        confirmations: number;
        required_confirmations: number;
        status: string;
        discrepancy_type: string;
        created_at: string;
      }>(
        `SELECT id, currency, network, expected_amount::text, received_amount::text,
                deposit_address, token_contract_address, tx_hash, confirmations,
                required_confirmations, status, discrepancy_type, created_at::text
         FROM public.crypto_deposits
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 50`,
        [session.userId]
      );

      const bep20 = await getConfiguredDepositNetworkInfo(client, "BEP20");
      const trc20 = await getConfiguredDepositNetworkInfo(client, "TRC20");

      return {
        networks: { BEP20: bep20, TRC20: trc20 },
        deposits: depositsRes.rows,
      };
    });

    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

const initiateSchema = z.object({
  network: z.enum(["BEP20", "TRC20"]),
  expectedAmount: z
    .string()
    .trim()
    .regex(/^\d+(\.\d+)?$/)
    .optional()
    .or(z.literal("")),
});

export async function POST(req: NextRequest) {
  const blocked = enforceApiSecurity(req, { rateLimitKey: "deposits:initiate", maxRequests: 20 });
  if (blocked) return blocked;

  try {
    const session = await requireSession();
    const body = await req.json();
    const parsed = initiateSchema.parse(body);
    const result = await initiateUsdtDeposit(session.userId, {
      network: parsed.network,
      expectedAmount: parsed.expectedAmount || undefined,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
