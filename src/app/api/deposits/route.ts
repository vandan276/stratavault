import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { withUserContext } from "@/lib/db/pool";
import { listAllGatewayNetworks } from "@/lib/gateway/networks";
import {
  createGatewayDepositRequest,
  expireStaleDepositRequests,
} from "@/lib/gateway/processor";
import { generateDepositQrDataUrl } from "@/lib/gateway/qrcode";
import { getExplorerTxUrl } from "@/lib/blockchain/address";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

export async function GET() {
  try {
    const session = await requireSession();

    const data = await withUserContext(session.userId, session.primaryRole, async (client) => {
      await expireStaleDepositRequests(client).catch(() => 0);

      const networks = await listAllGatewayNetworks(client);
      const requestsRes = await client.query<{
        id: string;
        payment_reference: string;
        network_code: "BEP20" | "TRC20";
        token_symbol: string;
        deposit_address: string;
        token_contract: string;
        expected_amount: string | null;
        received_amount: string | null;
        tx_hash: string | null;
        from_address: string | null;
        block_number: string | null;
        confirmations: number;
        required_confirmations: number;
        status: string;
        discrepancy_type: string;
        review_notes: string | null;
        reorg_detected: boolean;
        expires_at: string;
        detected_at: string | null;
        confirmed_at: string | null;
        credited_at: string | null;
        created_at: string;
      }>(
        `SELECT id, payment_reference, network_code, token_symbol, deposit_address,
                token_contract, expected_amount::text, received_amount::text, tx_hash,
                from_address, block_number::text, confirmations, required_confirmations,
                status, discrepancy_type, review_notes, reorg_detected,
                expires_at::text, detected_at::text, confirmed_at::text, credited_at::text,
                created_at::text
         FROM public.crypto_deposit_requests
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 50`,
        [session.userId]
      );
      const addressesRes = await client.query<{
        id: string;
        network_code: "BEP20" | "TRC20";
        token_symbol: string;
        address: string;
        address_source: string;
        derivation_path: string | null;
        is_unique_per_user: boolean;
        assigned_at: string | null;
      }>(
        `SELECT id, network_code, token_symbol, address, address_source,
                derivation_path, is_unique_per_user, assigned_at::text
         FROM public.crypto_deposit_addresses
         WHERE user_id = $1 AND is_active = TRUE`,
        [session.userId]
      );

      const deposits = requestsRes.rows.map((r) => {
        const net = networks[r.network_code];
        return {
          ...r,
          currency: r.token_symbol,
          network: r.network_code,
          token_contract_address: r.token_contract,
          explorerTxUrl: r.tx_hash
            ? getExplorerTxUrl(r.network_code, r.tx_hash, net.explorerTxUrl, net.isTestnet)
            : null,
          explorerAddressUrl: `${net.explorerAddressUrl.replace(/\/+$/, "")}/${r.deposit_address}`,
        };
      });

      const sanitizeNetwork = (net: (typeof networks)["BEP20"]) => ({
        code: net.code,
        name: net.name,
        isTestnet: net.isTestnet,
        enabled: net.isActive,
        depositAddress: net.treasuryAddress,
        depositAddressConfigured: net.depositAddressConfigured,
        hdEnabled: net.hdEnabled,
        contractAddress: net.token.contractAddress,
        decimals: net.token.decimals,
        requiredConfirmations: net.requiredConfirmations,
        minDeposit: net.token.minDeposit,
        maxDeposit: net.token.maxDeposit,
        explorerTxUrl: net.explorerTxUrl,
        explorerAddressUrl: net.explorerAddressUrl,
        healthStatus: net.healthStatus,
      });

      return {
        networks: {
          BEP20: sanitizeNetwork(networks.BEP20),
        },
        assignedAddresses: addressesRes.rows.filter((a) => a.network_code === "BEP20"),
        deposits,
      };
    });

    const latestActive = data.deposits.find(
      (d) => d.status === "Waiting for Payment" || d.status === "Detected" || d.status === "Confirming"
    );
    const activeQr = latestActive
      ? await generateDepositQrDataUrl(latestActive.deposit_address)
      : null;

    return NextResponse.json({
      ...data,
      activeInvoiceQrDataUrl: activeQr,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const initiateSchema = z.object({
  network: z.literal("BEP20", {
    message: "Only USDT (BEP20 / BNB Smart Chain) is supported. TRC20 is not allowed.",
  }),
  expectedAmount: z
    .string()
    .trim()
    .min(1, "Please enter a deposit amount in USDT.")
    .regex(/^\d+(\.\d+)?$/, "Amount must be a valid decimal number."),
});

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, { rateLimitKey: "deposits:initiate", maxRequests: 25 });
  if (blocked) return blocked;

  try {
    const session = await requireSession();
    const body = await req.json();
    const parsed = initiateSchema.parse(body);

    const result = await createGatewayDepositRequest(session.userId, {
      network: parsed.network,
      expectedAmount: parsed.expectedAmount || undefined,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
