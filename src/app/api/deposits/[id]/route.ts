import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { withUserContext } from "@/lib/db/pool";
import { getGatewayNetworkConfig } from "@/lib/gateway/networks";
import { generateDepositQrDataUrl } from "@/lib/gateway/qrcode";
import { verifyAndProgressGatewayDeposit } from "@/lib/gateway/listener";
import { getExplorerTxUrl } from "@/lib/blockchain/address";
import { AppError, handleApiError } from "@/lib/security/http";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession();
    const { id } = await context.params;
    const shouldSync = req.nextUrl.searchParams.get("sync") === "1";

    if (shouldSync) {
      const preCheck = await withUserContext(session.userId, session.primaryRole, async (client) => {
        const res = await client.query<{ tx_hash: string | null; status: string }>(
          `SELECT tx_hash, status FROM public.crypto_deposit_requests
           WHERE id = $1 AND user_id = $2`,
          [id, session.userId]
        );
        return res.rows[0] ?? null;
      });
      if (
        preCheck?.tx_hash &&
        (preCheck.status === "Detected" ||
          preCheck.status === "Confirming" ||
          preCheck.status === "Confirmed")
      ) {
        await verifyAndProgressGatewayDeposit({
          depositId: id,
          txHash: preCheck.tx_hash,
          enforceOwnerId: session.userId,
          source: "user_verify",
        }).catch(() => null);
      }
    }

    const detail = await withUserContext(session.userId, session.primaryRole, async (client) => {
      const reqRes = await client.query<{
        id: string;
        payment_reference: string;
        network_code: "BEP20" | "TRC20";
        token_symbol: string;
        deposit_address: string;
        token_contract: string;
        expected_amount: string | null;
        received_amount: string | null;
        confirmations: number;
        required_confirmations: number;
        status: string;
        discrepancy_type: string;
        tx_hash: string | null;
        from_address: string | null;
        block_number: string | null;
        reorg_detected: boolean;
        expires_at: string;
        review_notes: string | null;
        detected_at: string | null;
        confirmed_at: string | null;
        credited_at: string | null;
        created_at: string;
      }>(
        `SELECT id, payment_reference, network_code, token_symbol, deposit_address,
                token_contract, expected_amount::text, received_amount::text,
                confirmations, required_confirmations, status, discrepancy_type,
                tx_hash, from_address, block_number::text, reorg_detected,
                expires_at::text, review_notes, detected_at::text,
                confirmed_at::text, credited_at::text, created_at::text
         FROM public.crypto_deposit_requests
         WHERE id = $1 AND user_id = $2`,
        [id, session.userId]
      );

      const row = reqRes.rows[0];
      if (!row) {
        throw new AppError("Deposit request not found.", 404, "DEPOSIT_NOT_FOUND");
      }

      const netCfg = await getGatewayNetworkConfig(client, row.network_code, row.token_symbol);
      const txsRes = await client.query(
        `SELECT id, tx_hash, log_index, block_number::text, from_address, to_address,
                amount::text, confirmations, status, block_timestamp::text, created_at::text
         FROM public.crypto_transactions
         WHERE deposit_request_id = $1
         ORDER BY created_at DESC`,
        [row.id]
      );
      const auditRes = await client.query(
        `SELECT id, actor_type, event_type, previous_status, new_status,
                tx_hash, amount::text, details, created_at::text
         FROM public.payment_audit_logs
         WHERE deposit_request_id = $1
         ORDER BY created_at ASC`,
        [row.id]
      );

      return {
        request: {
          ...row,
          explorerTxUrl: row.tx_hash
            ? getExplorerTxUrl(row.network_code, row.tx_hash, netCfg.explorerTxUrl, netCfg.isTestnet)
            : null,
          explorerAddressUrl: `${netCfg.explorerAddressUrl.replace(/\/+$/, "")}/${row.deposit_address}`,
        },
        transactions: txsRes.rows,
        auditLogs: auditRes.rows,
      };
    });

    const qrDataUrl = await generateDepositQrDataUrl(detail.request.deposit_address);
    return NextResponse.json({ ...detail, qrDataUrl });
  } catch (err) {
    return handleApiError(err);
  }
}
