import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { withSystemContext } from "@/lib/db/pool";
import { listAllGatewayNetworks } from "@/lib/gateway/networks";
import { adminResolveGatewayDepositReview } from "@/lib/gateway/processor";
import {
  runGatewaySyncCycle,
  syncNetworkBlockListener,
  verifyAndProgressGatewayDeposit,
} from "@/lib/gateway/listener";
import { getExplorerTxUrl } from "@/lib/blockchain/address";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("deposits.read");

    const network = req.nextUrl.searchParams.get("network")?.trim() ?? "";
    const status = req.nextUrl.searchParams.get("status")?.trim() ?? "";
    const userId = req.nextUrl.searchParams.get("userId")?.trim() ?? "";
    const txHash = req.nextUrl.searchParams.get("txHash")?.trim() ?? "";
    const dateFrom = req.nextUrl.searchParams.get("dateFrom")?.trim() ?? "";
    const dateTo = req.nextUrl.searchParams.get("dateTo")?.trim() ?? "";
    const inspectId = req.nextUrl.searchParams.get("inspectId")?.trim() ?? "";

    const data = await withSystemContext(async (client) => {
      const networks = await listAllGatewayNetworks(client);

      if (inspectId) {
        const reqRes = await client.query(
          `SELECT dr.*, u.email AS user_email, p.full_name AS user_name,
                  dr.expected_amount::text, dr.received_amount::text,
                  dr.block_number::text, dr.expires_at::text,
                  dr.detected_at::text, dr.confirmed_at::text,
                  dr.credited_at::text, dr.created_at::text
           FROM public.crypto_deposit_requests dr
           JOIN public.users u ON u.id = dr.user_id
           LEFT JOIN public.user_profiles p ON p.user_id = dr.user_id
           WHERE dr.id = $1`,
          [inspectId]
        );
        const txRes = await client.query(
          `SELECT id, network_code, token_symbol, direction, tx_hash, log_index,
                  block_number::text, block_hash, from_address, to_address,
                  token_contract, amount::text, confirmations, verified_on_chain,
                  status, raw_payload, created_at::text
           FROM public.crypto_transactions
           WHERE deposit_request_id = $1
           ORDER BY created_at DESC`,
          [inspectId]
        );
        const auditRes = await client.query(
          `SELECT pal.id, pal.actor_type, u.email AS actor_email, pal.event_type,
                  pal.previous_status, pal.new_status, pal.tx_hash, pal.amount::text,
                  pal.details, pal.created_at::text
           FROM public.payment_audit_logs pal
           LEFT JOIN public.users u ON u.id = pal.actor_user_id
           WHERE pal.deposit_request_id = $1
           ORDER BY pal.created_at ASC`,
          [inspectId]
        );
        const r = reqRes.rows[0];
        const net = r ? networks[r.network_code as "BEP20" | "TRC20"] : null;
        return {
          inspection: {
            request: r
              ? {
                  ...r,
                  explorerTxUrl: r.tx_hash && net
                    ? getExplorerTxUrl(r.network_code, r.tx_hash, net.explorerTxUrl, net.isTestnet)
                    : null,
                  explorerAddressUrl: net
                    ? `${net.explorerAddressUrl.replace(/\/+$/, "")}/${r.deposit_address}`
                    : null,
                }
              : null,
            transactions: txRes.rows,
            auditLogs: auditRes.rows,
          },
        };
      }

      const kpiRes = await client.query<{
        total_deposits: string;
        confirmed_deposits: string;
        pending_deposits: string;
        failed_deposits: string;
        total_usdt_received: string;
        bep20_volume: string;
        trc20_volume: string;
        suspicious_transactions: string;
      }>(
        `SELECT
           COUNT(*)::text AS total_deposits,
           COUNT(*) FILTER (WHERE status IN ('Confirmed', 'Credited'))::text AS confirmed_deposits,
           COUNT(*) FILTER (WHERE status IN ('Created', 'Waiting for Payment', 'Detected', 'Confirming'))::text AS pending_deposits,
           COUNT(*) FILTER (WHERE status IN ('Failed', 'Expired'))::text AS failed_deposits,
           COALESCE(SUM(received_amount) FILTER (WHERE status IN ('Confirmed', 'Credited')), 0)::text AS total_usdt_received,
           COALESCE(SUM(received_amount) FILTER (WHERE network_code = 'BEP20' AND status IN ('Confirmed', 'Credited')), 0)::text AS bep20_volume,
           COALESCE(SUM(received_amount) FILTER (WHERE network_code = 'TRC20' AND status IN ('Confirmed', 'Credited')), 0)::text AS trc20_volume,
           COUNT(*) FILTER (WHERE status = 'Under Review' OR discrepancy_type <> 'none')::text AS suspicious_transactions
         FROM public.crypto_deposit_requests`
      );
      const listRes = await client.query<{
        id: string;
        payment_reference: string;
        user_id: string;
        user_email: string;
        network_code: "BEP20" | "TRC20";
        token_symbol: string;
        deposit_address: string;
        expected_amount: string | null;
        received_amount: string | null;
        tx_hash: string | null;
        from_address: string | null;
        block_number: string | null;
        confirmations: number;
        required_confirmations: number;
        status: string;
        discrepancy_type: string;
        reorg_detected: boolean;
        review_notes: string | null;
        expires_at: string;
        created_at: string;
      }>(
        `SELECT dr.id, dr.payment_reference, dr.user_id, u.email AS user_email,
                dr.network_code, dr.token_symbol, dr.deposit_address,
                dr.expected_amount::text, dr.received_amount::text, dr.tx_hash,
                dr.from_address, dr.block_number::text, dr.confirmations,
                dr.required_confirmations, dr.status, dr.discrepancy_type,
                dr.reorg_detected, dr.review_notes, dr.expires_at::text,
                dr.created_at::text
         FROM public.crypto_deposit_requests dr
         JOIN public.users u ON u.id = dr.user_id
         WHERE ($1 = '' OR dr.network_code = $1)
           AND ($2 = '' OR dr.status = $2)
           AND ($3 = '' OR dr.user_id::text ILIKE $4 OR u.email ILIKE $4)
           AND ($5 = '' OR COALESCE(dr.tx_hash, '') ILIKE $6 OR dr.payment_reference ILIKE $6)
           AND ($7 = '' OR dr.created_at >= $7::date)
           AND ($8 = '' OR dr.created_at < ($8::date + INTERVAL '1 day'))
         ORDER BY dr.created_at DESC
         LIMIT 150`,
        [
          network,
          status,
          userId,
          `%${userId}%`,
          txHash,
          `%${txHash}%`,
          dateFrom,
          dateTo,
        ]
      );
      const unmatchedRes = await client.query(
        `SELECT id, network_code, token_symbol, tx_hash, block_number::text,
                from_address, to_address, amount::text, confirmations, status, created_at::text
         FROM public.crypto_transactions
         WHERE direction = 'inbound' AND deposit_request_id IS NULL
         ORDER BY created_at DESC
         LIMIT 30`
      );

      const deposits = listRes.rows.map((r) => {
        const net = networks[r.network_code];
        return {
          ...r,
          explorerTxUrl: r.tx_hash
            ? getExplorerTxUrl(r.network_code, r.tx_hash, net.explorerTxUrl, net.isTestnet)
            : null,
          explorerAddressUrl: `${net.explorerAddressUrl.replace(/\/+$/, "")}/${r.deposit_address}`,
        };
      });

      return {
        kpis: kpiRes.rows[0],
        deposits,
        unmatchedTransactions: unmatchedRes.rows,
      };
    });

    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

const adminActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("resolve_review"),
    requestId: z.string().uuid(),
    decision: z.enum(["credit_verified_amount", "mark_failed"]),
    notes: z.string().trim().min(5),
  }),
  z.object({
    action: z.literal("sync_confirmations"),
    requestId: z.string().uuid(),
    txHash: z.string().trim().min(20),
  }),
  z.object({
    action: z.literal("run_listener_scan"),
    network: z.enum(["BEP20", "TRC20", "ALL"]).default("ALL"),
  }),
]);

export async function POST(req: NextRequest) {
  const blocked = enforceApiSecurity(req, { rateLimitKey: "admin:crypto-payments", maxRequests: 30 });
  if (blocked) return blocked;

  try {
    const body = await req.json();
    const parsed = adminActionSchema.parse(body);

    if (parsed.action === "resolve_review") {
      const session = await requirePermission("deposits.review");
      const res = await adminResolveGatewayDepositReview({
        requestId: parsed.requestId,
        adminUserId: session.userId,
        decision: parsed.decision,
        notes: parsed.notes,
      });
      return NextResponse.json(res);
    }

    if (parsed.action === "sync_confirmations") {
      const session = await requirePermission("deposits.review");
      const res = await verifyAndProgressGatewayDeposit({
        depositId: parsed.requestId,
        txHash: parsed.txHash,
        actorUserId: session.userId,
        source: "listener",
      });
      return NextResponse.json(res);
    }

    await requirePermission("settings.manage");
    if (parsed.network === "ALL") {
      const telemetry = await runGatewaySyncCycle();
      return NextResponse.json({ scanned: true, telemetry });
    }
    const telemetry = await syncNetworkBlockListener(parsed.network);
    return NextResponse.json({ scanned: true, telemetry });
  } catch (err) {
    return handleApiError(err);
  }
}
