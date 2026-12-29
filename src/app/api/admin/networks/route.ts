import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { withSystemContext } from "@/lib/db/pool";
import {
  listAllGatewayNetworks,
  removeGatewayDepositAddress,
  runNetworkHealthCheck,
  updateGatewayNetworkConfig,
} from "@/lib/gateway/networks";
import { importCustodyPoolAddresses } from "@/lib/gateway/address-manager";
import { syncNetworkBlockListener } from "@/lib/gateway/listener";
import { recordAdminAction } from "@/lib/audit/logger";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

export async function GET() {
  try {
    await requirePermission("audit.read");

    const data = await withSystemContext(async (client) => {
      const networks = await listAllGatewayNetworks(client);
      const addrStatsRes = await client.query<{
        network_code: string;
        total_addresses: string;
        assigned_addresses: string;
        pool_available: string;
      }>(
        `SELECT
           network_code,
           COUNT(*)::text AS total_addresses,
           COUNT(*) FILTER (WHERE user_id IS NOT NULL AND is_active = TRUE)::text AS assigned_addresses,
           COUNT(*) FILTER (WHERE address_source = 'custody_pool' AND user_id IS NULL AND is_active = TRUE)::text AS pool_available
         FROM public.crypto_deposit_addresses
         GROUP BY network_code`
      );
      const activeAddrsRes = await client.query<{
        network_code: "BEP20";
        address: string;
        address_source: string;
        assigned_users: string;
        latest_created_at: string;
      }>(
        `SELECT
           network_code,
           address,
           address_source,
           COUNT(DISTINCT user_id)::text AS assigned_users,
           MAX(created_at)::text AS latest_created_at
         FROM public.crypto_deposit_addresses
         WHERE is_active = TRUE AND network_code = 'BEP20'
         GROUP BY network_code, address, address_source
         ORDER BY MAX(created_at) DESC
         LIMIT 100`
      );
      const logsRes = await client.query(
        `SELECT id, network_code, log_type, severity, block_number::text,
                latency_ms, message, details, created_at::text
         FROM public.crypto_network_logs
         WHERE network_code = 'BEP20'
         ORDER BY created_at DESC
         LIMIT 80`
      );

      return {
        networks: { BEP20: networks.BEP20 },
        addressStats: addrStatsRes.rows.filter((s) => s.network_code === "BEP20"),
        activeAddresses: activeAddrsRes.rows,
        logs: logsRes.rows,
      };
    });

    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

const networkPostSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update_network"),
    networkCode: z.literal("BEP20"),
    name: z.string().trim().min(2).optional(),
    chainId: z.coerce.number().int().min(0).optional(),
    isTestnet: z.boolean().optional(),
    rpcUrl: z.string().trim().url().optional(),
    rpcFallbackUrl: z.string().trim().optional(),
    explorerTxUrl: z.string().trim().url().optional(),
    explorerAddressUrl: z.string().trim().url().optional(),
    requiredConfirmations: z.coerce.number().int().min(1).max(200).optional(),
    scanBatchSize: z.coerce.number().int().min(1).max(2000).optional(),
    reorgRollbackBlocks: z.coerce.number().int().min(1).max(100).optional(),
    treasuryAddress: z.string().trim().optional(),
    hdXpub: z.string().trim().optional(),
    contractAddress: z.string().trim().optional(),
    minDeposit: z.string().trim().regex(/^\d+(\.\d+)?$/).optional(),
    maxDeposit: z.string().trim().regex(/^\d+(\.\d+)?$/).optional(),
    underpaymentTolerance: z.string().trim().regex(/^\d+(\.\d+)?$/).optional(),
    minWithdrawal: z.string().trim().regex(/^\d+(\.\d+)?$/).optional(),
    maxWithdrawal: z.string().trim().regex(/^\d+(\.\d+)?$/).optional(),
    withdrawalFee: z.string().trim().regex(/^\d+(\.\d+)?$/).optional(),
    isActive: z.boolean().optional(),
    reason: z.string().trim().min(3),
  }),
  z.object({
    action: z.literal("health_check"),
    networkCode: z.literal("BEP20"),
  }),
  z.object({
    action: z.literal("run_scan"),
    networkCode: z.literal("BEP20"),
  }),
  z.object({
    action: z.literal("import_custody_pool"),
    networkCode: z.literal("BEP20"),
    addressesText: z.string().trim().min(10),
  }),
  z.object({
    action: z.literal("remove_deposit_address"),
    networkCode: z.literal("BEP20"),
    address: z.string().trim().min(10),
  }),
]);

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, { rateLimitKey: "admin:networks", maxRequests: 30 });
  if (blocked) return blocked;

  try {
    const body = await req.json();
    const parsed = networkPostSchema.parse(body);

    if (parsed.action === "health_check") {
      await requirePermission("audit.read");
      const probe = await runNetworkHealthCheck(parsed.networkCode);
      return NextResponse.json(probe);
    }

    if (parsed.action === "run_scan") {
      await requirePermission("settings.manage");
      const telemetry = await syncNetworkBlockListener(parsed.networkCode);
      return NextResponse.json(telemetry);
    }

    if (parsed.action === "import_custody_pool") {
      const session = await requirePermission("settings.manage");
      const addresses = parsed.addressesText
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await importCustodyPoolAddresses({
        adminUserId: session.userId,
        networkCode: parsed.networkCode,
        addresses,
      });
      return NextResponse.json(res);
    }

    if (parsed.action === "remove_deposit_address") {
      const session = await requirePermission("settings.manage");
      const res = await removeGatewayDepositAddress({
        networkCode: parsed.networkCode,
        address: parsed.address,
      });
      await withSystemContext((client) =>
        recordAdminAction(client, {
          adminUserId: session.userId,
          actionType: "gateway_deposit_address_removed",
          targetType: "crypto_network",
          targetId: parsed.networkCode,
          reason: `Removed old ${parsed.networkCode} deposit address ${parsed.address}`,
          newState: res,
        })
      );
      return NextResponse.json(res);
    }

    const session = await requirePermission("settings.manage");
    const updated = await updateGatewayNetworkConfig({
      networkCode: parsed.networkCode,
      name: parsed.name,
      chainId: parsed.chainId,
      isTestnet: parsed.isTestnet,
      rpcUrl: parsed.rpcUrl,
      rpcFallbackUrl: parsed.rpcFallbackUrl,
      explorerTxUrl: parsed.explorerTxUrl,
      explorerAddressUrl: parsed.explorerAddressUrl,
      requiredConfirmations: parsed.requiredConfirmations,
      scanBatchSize: parsed.scanBatchSize,
      reorgRollbackBlocks: parsed.reorgRollbackBlocks,
      treasuryAddress: parsed.treasuryAddress,
      hdXpub: parsed.hdXpub,
      contractAddress: parsed.contractAddress,
      minDeposit: parsed.minDeposit,
      maxDeposit: parsed.maxDeposit,
      underpaymentTolerance: parsed.underpaymentTolerance,
      minWithdrawal: parsed.minWithdrawal,
      maxWithdrawal: parsed.maxWithdrawal,
      withdrawalFee: parsed.withdrawalFee,
      isActive: parsed.isActive,
    });

    await withSystemContext((client) =>
      recordAdminAction(client, {
        adminUserId: session.userId,
        actionType: "gateway_network_updated",
        targetType: "crypto_network",
        targetId: parsed.networkCode,
        reason: parsed.reason,
        newState: {
          rpcUrl: updated.rpcUrl,
          contract: updated.token.contractAddress,
          requiredConfirmations: updated.requiredConfirmations,
          isActive: updated.isActive,
          isTestnet: updated.isTestnet,
          hdEnabled: updated.hdEnabled,
        },
      })
    );

    return NextResponse.json({ updated: true, network: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
