import type { PoolClient } from "pg";
import { getEnv } from "@/lib/env";
import { withSystemContext } from "@/lib/db/pool";
import {
  isValidExtendedPublicKey,
  isValidNetworkAddress,
  normalizeBep20Address,
} from "@/lib/blockchain/address";
import { checkBep20RpcHealth } from "@/lib/blockchain/bep20";
import { checkTrc20RpcHealth } from "@/lib/blockchain/trc20";
import { AppError } from "@/lib/security/http";

export interface GatewayNetworkConfig {
  code: "BEP20" | "TRC20";
  name: string;
  adapterType: "evm" | "tron";
  chainId: number;
  isTestnet: boolean;
  nativeSymbol: string;
  rpcUrl: string;
  rpcFallbackUrl: string;
  explorerTxUrl: string;
  explorerAddressUrl: string;
  requiredConfirmations: number;
  scanBatchSize: number;
  reorgRollbackBlocks: number;
  treasuryAddress: string;
  hdXpub: string;
  hdEnabled: boolean;
  custodyPoolAvailable: number;
  depositAddressConfigured: boolean;
  healthStatus: string;
  lastHealthCheckAt: string | null;
  lastLatencyMs: number | null;
  lastError: string | null;
  isActive: boolean;
  token: {
    symbol: string;
    name: string;
    contractAddress: string;
    decimals: number;
    minDeposit: string;
    maxDeposit: string;
    underpaymentTolerance: string;
    minWithdrawal: string;
    maxWithdrawal: string;
    withdrawalFee: string;
    isActive: boolean;
  };
  checkpoint: {
    lastScannedBlock: number;
    latestChainBlock: number;
    reorgRollbackCount: number;
    status: string;
    lastScanAt: string | null;
    lastError: string | null;
  };
}

export async function getGatewayNetworkConfig(
  client: PoolClient,
  networkCode: "BEP20" | "TRC20",
  tokenSymbol = "USDT"
): Promise<GatewayNetworkConfig> {
  const env = getEnv();

  const netRes = await client.query<{
    code: "BEP20" | "TRC20";
    name: string;
    adapter_type: "evm" | "tron";
    chain_id: number;
    is_testnet: boolean;
    native_symbol: string;
    rpc_url: string;
    rpc_fallback_url: string;
    explorer_tx_url: string;
    explorer_address_url: string;
    required_confirmations: number;
    scan_batch_size: number;
    reorg_rollback_blocks: number;
    treasury_address: string;
    hd_xpub: string;
    health_status: string;
    last_health_check_at: string | null;
    last_latency_ms: number | null;
    last_error: string | null;
    is_active: boolean;
  }>(`SELECT * FROM public.crypto_networks WHERE code = $1`, [networkCode]);

  const tokRes = await client.query<{
    symbol: string;
    name: string;
    contract_address: string;
    decimals: number;
    min_deposit: string;
    max_deposit: string;
    underpayment_tolerance: string;
    min_withdrawal: string;
    max_withdrawal: string;
    withdrawal_fee: string;
    is_active: boolean;
  }>(
    `SELECT symbol, name, contract_address, decimals,
            min_deposit::text, max_deposit::text, underpayment_tolerance::text,
            min_withdrawal::text, max_withdrawal::text, withdrawal_fee::text, is_active
     FROM public.crypto_tokens
     WHERE network_code = $1 AND symbol = $2`,
    [networkCode, tokenSymbol]
  );

  const cpRes = await client.query<{
    last_scanned_block: string;
    latest_chain_block: string;
    reorg_rollback_count: number;
    status: string;
    last_scan_at: string | null;
    last_error: string | null;
  }>(
    `SELECT last_scanned_block::text, latest_chain_block::text, reorg_rollback_count,
            status, last_scan_at::text, last_error
     FROM public.crypto_block_checkpoints WHERE network_code = $1`,
    [networkCode]
  );

  const poolCountRes = await client.query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt FROM public.crypto_deposit_addresses
     WHERE network_code = $1 AND address_source = 'custody_pool' AND user_id IS NULL AND is_active = TRUE`,
    [networkCode]
  );

  const legacySettingRes = await client.query<{
    setting_value: Record<
      string,
      { enabled?: boolean; contract?: string; requiredConfirmations?: number; depositAddress?: string }
    >;
  }>(`SELECT setting_value FROM public.platform_settings WHERE setting_key = 'networks.usdt'`);

  const netRow = netRes.rows[0];
  const tokRow = tokRes.rows[0];
  const legacyCfg = legacySettingRes.rows[0]?.setting_value?.[networkCode] ?? {};
  const envTreasury =
    networkCode === "BEP20"
      ? env.TREASURY_DEPOSIT_ADDRESS_BEP20
      : env.TREASURY_DEPOSIT_ADDRESS_TRC20;
  const envXpub = networkCode === "BEP20" ? env.HD_XPUB_BEP20 : env.HD_XPUB_TRC20;

  const treasuryAddress = (
    netRow?.treasury_address ||
    legacyCfg.depositAddress ||
    envTreasury ||
    ""
  ).trim();
  const hdXpub = (netRow?.hd_xpub || envXpub || "").trim();
  const custodyPoolAvailable = Number(poolCountRes.rows[0]?.cnt ?? 0);

  const contractAddress = (
    tokRow?.contract_address ||
    legacyCfg.contract ||
    (networkCode === "BEP20" ? env.USDT_BEP20_CONTRACT : env.USDT_TRC20_CONTRACT)
  ).trim();

  const isTestnet = netRow?.is_testnet ?? (networkCode === "BEP20" ? env.BSC_CHAIN_ID === 97 : /nile|shasta/i.test(env.TRON_RPC_URL));
  const rpcUrl =
    netRow?.rpc_url || (networkCode === "BEP20" ? env.BSC_RPC_URL : env.TRON_RPC_URL);
  const rpcFallbackUrl =
    netRow?.rpc_fallback_url ??
    (networkCode === "BEP20" ? env.BSC_RPC_FALLBACK_URL : env.TRON_RPC_FALLBACK_URL);

  const explorerTxUrl =
    netRow?.explorer_tx_url ||
    (networkCode === "BEP20"
      ? isTestnet
        ? "https://testnet.bscscan.com/tx/"
        : "https://bscscan.com/tx/"
      : isTestnet
      ? "https://nile.tronscan.org/#/transaction/"
      : "https://tronscan.org/#/transaction/");

  const explorerAddressUrl =
    netRow?.explorer_address_url ||
    (networkCode === "BEP20"
      ? isTestnet
        ? "https://testnet.bscscan.com/address/"
        : "https://bscscan.com/address/"
      : isTestnet
      ? "https://nile.tronscan.org/#/address/"
      : "https://tronscan.org/#/address/");

  const hdEnabled = hdXpub.length > 0 && isValidExtendedPublicKey(hdXpub);
  const depositAddressConfigured =
    hdEnabled || custodyPoolAvailable > 0 || treasuryAddress.length > 0;

  return {
    code: networkCode,
    name:
      netRow?.name ||
      (networkCode === "BEP20" ? "BNB Smart Chain (BEP20)" : "TRON Network (TRC20)"),
    adapterType: netRow?.adapter_type || (networkCode === "BEP20" ? "evm" : "tron"),
    chainId: netRow?.chain_id ?? (networkCode === "BEP20" ? env.BSC_CHAIN_ID : 0),
    isTestnet,
    nativeSymbol: netRow?.native_symbol || (networkCode === "BEP20" ? "BNB" : "TRX"),
    rpcUrl,
    rpcFallbackUrl,
    explorerTxUrl,
    explorerAddressUrl,
    requiredConfirmations:
      netRow?.required_confirmations ??
      legacyCfg.requiredConfirmations ??
      (networkCode === "BEP20" ? env.BSC_REQUIRED_CONFIRMATIONS : env.TRON_REQUIRED_CONFIRMATIONS),
    scanBatchSize: netRow?.scan_batch_size ?? 50,
    reorgRollbackBlocks: netRow?.reorg_rollback_blocks ?? 6,
    treasuryAddress,
    hdXpub,
    hdEnabled,
    custodyPoolAvailable,
    depositAddressConfigured,
    healthStatus: netRow?.health_status ?? "unconfigured",
    lastHealthCheckAt: netRow?.last_health_check_at ?? null,
    lastLatencyMs: netRow?.last_latency_ms ?? null,
    lastError: netRow?.last_error ?? null,
    isActive: (netRow?.is_active ?? true) && legacyCfg.enabled !== false,
    token: {
      symbol: tokRow?.symbol ?? "USDT",
      name: tokRow?.name ?? `Tether USD (${networkCode})`,
      contractAddress,
      decimals: tokRow?.decimals ?? (networkCode === "BEP20" ? 18 : 6),
      minDeposit: tokRow?.min_deposit ?? "10",
      maxDeposit: tokRow?.max_deposit ?? "1000000",
      underpaymentTolerance: tokRow?.underpayment_tolerance ?? "0.5",
      minWithdrawal: tokRow?.min_withdrawal ?? "20",
      maxWithdrawal: tokRow?.max_withdrawal ?? "500000",
      withdrawalFee: tokRow?.withdrawal_fee ?? (networkCode === "BEP20" ? "1" : "2"),
      isActive: tokRow?.is_active ?? true,
    },
    checkpoint: {
      lastScannedBlock: Number(cpRes.rows[0]?.last_scanned_block ?? 0),
      latestChainBlock: Number(cpRes.rows[0]?.latest_chain_block ?? 0),
      reorgRollbackCount: cpRes.rows[0]?.reorg_rollback_count ?? 0,
      status: cpRes.rows[0]?.status ?? "idle",
      lastScanAt: cpRes.rows[0]?.last_scan_at ?? null,
      lastError: cpRes.rows[0]?.last_error ?? null,
    },
  };
}

export async function listAllGatewayNetworks(client: PoolClient) {
  const bep20 = await getGatewayNetworkConfig(client, "BEP20");
  const trc20 = await getGatewayNetworkConfig(client, "TRC20");
  return { BEP20: bep20, TRC20: trc20 };
}

export async function runNetworkHealthCheck(networkCode: "BEP20" | "TRC20") {
  const cfg = await withSystemContext((client) =>
    getGatewayNetworkConfig(client, networkCode)
  );
  const env = getEnv();

  const probe =
    networkCode === "BEP20"
      ? await checkBep20RpcHealth(cfg.rpcUrl, cfg.chainId)
      : await checkTrc20RpcHealth(cfg.rpcUrl, env.TRON_API_KEY);

  const healthStatus = probe.healthy ? "healthy" : "down";

  await withSystemContext(async (client) => {
    await client.query(
      `UPDATE public.crypto_networks
       SET health_status = $1,
           last_health_check_at = NOW(),
           last_latency_ms = $2,
           last_error = $3
       WHERE code = $4`,
      [healthStatus, probe.latencyMs, probe.error, networkCode]
    );

    if (probe.healthy && probe.blockNumber > 0) {
      await client.query(
        `UPDATE public.crypto_block_checkpoints
         SET latest_chain_block = GREATEST(latest_chain_block, $1)
         WHERE network_code = $2`,
        [probe.blockNumber, networkCode]
      );
    }

    await client.query(
      `INSERT INTO public.crypto_network_logs (
        network_code, log_type, severity, block_number, latency_ms, message, details
      ) VALUES ($1, 'rpc_health', $2, $3, $4, $5, $6::jsonb)`,
      [
        networkCode,
        probe.healthy ? "info" : "error",
        probe.blockNumber || null,
        probe.latencyMs,
        probe.healthy
          ? `${networkCode} RPC node responded at block #${probe.blockNumber} (${probe.latencyMs}ms)`
          : `${networkCode} RPC health probe failed: ${probe.error}`,
        JSON.stringify(probe),
      ]
    );
  });

  return { networkCode, healthStatus, ...probe };
}

export async function updateGatewayNetworkConfig(input: {
  networkCode: "BEP20" | "TRC20";
  name?: string;
  chainId?: number;
  isTestnet?: boolean;
  rpcUrl?: string;
  rpcFallbackUrl?: string;
  explorerTxUrl?: string;
  explorerAddressUrl?: string;
  requiredConfirmations?: number;
  scanBatchSize?: number;
  reorgRollbackBlocks?: number;
  treasuryAddress?: string;
  hdXpub?: string;
  isActive?: boolean;
  contractAddress?: string;
  minDeposit?: string;
  maxDeposit?: string;
  underpaymentTolerance?: string;
  minWithdrawal?: string;
  maxWithdrawal?: string;
  withdrawalFee?: string;
}) {
  if (input.treasuryAddress !== undefined && input.treasuryAddress.trim() !== "") {
    if (!isValidNetworkAddress(input.networkCode, input.treasuryAddress.trim())) {
      throw new AppError(
        `Invalid ${input.networkCode} treasury address format.`,
        400,
        "INVALID_TREASURY_ADDRESS"
      );
    }
  }
  if (input.hdXpub !== undefined && input.hdXpub.trim() !== "") {
    if (!isValidExtendedPublicKey(input.hdXpub.trim())) {
      throw new AppError(
        "Invalid extended public key (only xpub/tpub allowed; never enter private keys or xprv).",
        400,
        "INVALID_XPUB"
      );
    }
  }
  if (input.contractAddress !== undefined && input.contractAddress.trim() !== "") {
    if (!isValidNetworkAddress(input.networkCode, input.contractAddress.trim())) {
      throw new AppError(
        `Invalid ${input.networkCode} token contract address.`,
        400,
        "INVALID_CONTRACT_ADDRESS"
      );
    }
  }

  return withSystemContext(async (client) => {
    const cleanTreasury =
      input.treasuryAddress !== undefined
        ? input.treasuryAddress.trim()
          ? input.networkCode === "BEP20"
            ? normalizeBep20Address(input.treasuryAddress.trim())
            : input.treasuryAddress.trim()
          : ""
        : undefined;

    await client.query(
      `UPDATE public.crypto_networks
       SET name = COALESCE($1, name),
           chain_id = COALESCE($2, chain_id),
           is_testnet = COALESCE($3, is_testnet),
           rpc_url = COALESCE($4, rpc_url),
           rpc_fallback_url = COALESCE($5, rpc_fallback_url),
           explorer_tx_url = COALESCE($6, explorer_tx_url),
           explorer_address_url = COALESCE($7, explorer_address_url),
           required_confirmations = COALESCE($8, required_confirmations),
           scan_batch_size = COALESCE($9, scan_batch_size),
           reorg_rollback_blocks = COALESCE($10, reorg_rollback_blocks),
           treasury_address = COALESCE($11, treasury_address),
           hd_xpub = COALESCE($12, hd_xpub),
           is_active = COALESCE($13, is_active)
       WHERE code = $14`,
      [
        input.name ?? null,
        input.chainId ?? null,
        input.isTestnet ?? null,
        input.rpcUrl?.trim() ?? null,
        input.rpcFallbackUrl !== undefined ? input.rpcFallbackUrl.trim() : null,
        input.explorerTxUrl?.trim() ?? null,
        input.explorerAddressUrl?.trim() ?? null,
        input.requiredConfirmations ?? null,
        input.scanBatchSize ?? null,
        input.reorgRollbackBlocks ?? null,
        cleanTreasury ?? null,
        input.hdXpub !== undefined ? input.hdXpub.trim() : null,
        input.isActive ?? null,
        input.networkCode,
      ]
    );

    const cleanContract =
      input.contractAddress !== undefined && input.contractAddress.trim()
        ? input.networkCode === "BEP20"
          ? normalizeBep20Address(input.contractAddress.trim())
          : input.contractAddress.trim()
        : null;

    await client.query(
      `UPDATE public.crypto_tokens
       SET contract_address = COALESCE($1, contract_address),
           min_deposit = COALESCE($2::numeric, min_deposit),
           max_deposit = COALESCE($3::numeric, max_deposit),
           underpayment_tolerance = COALESCE($4::numeric, underpayment_tolerance),
           min_withdrawal = COALESCE($5::numeric, min_withdrawal),
           max_withdrawal = COALESCE($6::numeric, max_withdrawal),
           withdrawal_fee = COALESCE($7::numeric, withdrawal_fee)
       WHERE network_code = $8 AND symbol = 'USDT'`,
      [
        cleanContract,
        input.minDeposit ?? null,
        input.maxDeposit ?? null,
        input.underpaymentTolerance ?? null,
        input.minWithdrawal ?? null,
        input.maxWithdrawal ?? null,
        input.withdrawalFee ?? null,
        input.networkCode,
      ]
    );

    // If treasuryAddress was updated or cleared, retire old shared treasury deposit rows
    // and immediately sync platform_settings['networks.usdt'].depositAddress so empty clears stick
    if (cleanTreasury !== undefined) {
      await client.query(
        `UPDATE public.crypto_deposit_addresses
         SET is_active = FALSE
         WHERE network_code = $1
           AND address_source = 'treasury_shared'
           AND is_active = TRUE
           AND ($2 = '' OR LOWER(address) <> LOWER($2))`,
        [input.networkCode, cleanTreasury]
      );
      await client.query(
        `UPDATE public.wallet_addresses
         SET is_active = FALSE
         WHERE network = $1
           AND address_purpose = 'deposit'
           AND is_active = TRUE
           AND ($2 = '' OR LOWER(address) <> LOWER($2))`,
        [input.networkCode, cleanTreasury]
      );
      await client.query(
        `UPDATE public.platform_settings
         SET setting_value = jsonb_set(
           setting_value,
           ARRAY[$1::text, 'depositAddress'],
           to_jsonb($2::text),
           true
         )
         WHERE setting_key = 'networks.usdt'`,
        [input.networkCode, cleanTreasury]
      );
    }

    // Sync legacy platform_settings['networks.usdt'] so existing readers stay aligned
    const updatedCfg = await getGatewayNetworkConfig(client, input.networkCode);
    const effectiveTreasury =
      cleanTreasury !== undefined ? cleanTreasury : updatedCfg.treasuryAddress;
    await client.query(
      `UPDATE public.platform_settings
       SET setting_value = jsonb_set(
         setting_value,
         ARRAY[$1::text],
         jsonb_build_object(
           'enabled', $2::boolean,
           'name', $3::text,
           'contract', $4::text,
           'requiredConfirmations', $5::int,
           'decimals', $6::int,
           'depositAddress', $7::text
         ),
         true
       )
       WHERE setting_key = 'networks.usdt'`,
      [
        input.networkCode,
        updatedCfg.isActive,
        updatedCfg.name,
        updatedCfg.token.contractAddress,
        updatedCfg.requiredConfirmations,
        updatedCfg.token.decimals,
        effectiveTreasury,
      ]
    );

    return {
      ...updatedCfg,
      treasuryAddress: effectiveTreasury,
    };
  });
}

export async function removeGatewayDepositAddress(input: {
  networkCode: "BEP20" | "TRC20";
  address: string;
}) {
  const cleanAddr = input.address.trim();
  if (!cleanAddr) {
    throw new AppError("Address is required.", 400, "INVALID_ADDRESS");
  }

  return withSystemContext(async (client) => {
    const depRes = await client.query(
      `UPDATE public.crypto_deposit_addresses
       SET is_active = FALSE
       WHERE network_code = $1
         AND LOWER(address) = LOWER($2)
         AND is_active = TRUE`,
      [input.networkCode, cleanAddr]
    );

    await client.query(
      `UPDATE public.wallet_addresses
       SET is_active = FALSE
       WHERE network = $1
         AND address_purpose = 'deposit'
         AND LOWER(address) = LOWER($2)
         AND is_active = TRUE`,
      [input.networkCode, cleanAddr]
    );

    // If this address was the network's configured treasury deposit address, clear it too
    const netRes = await client.query<{ treasury_address: string | null }>(
      `SELECT treasury_address FROM public.crypto_networks WHERE code = $1`,
      [input.networkCode]
    );
    const matchedTreasury =
      (netRes.rows[0]?.treasury_address ?? "").toLowerCase() === cleanAddr.toLowerCase();

    if (matchedTreasury) {
      await client.query(
        `UPDATE public.crypto_networks SET treasury_address = '' WHERE code = $1`,
        [input.networkCode]
      );
      await client.query(
        `UPDATE public.platform_settings
         SET setting_value = jsonb_set(
           setting_value,
           ARRAY[$1::text, 'depositAddress'],
           to_jsonb(''::text),
           true
         )
         WHERE setting_key = 'networks.usdt'`,
        [input.networkCode]
      );
    }

    return {
      removed: true,
      networkCode: input.networkCode,
      address: cleanAddr,
      deactivatedAssignments: depRes.rowCount ?? 0,
      clearedTreasuryFallback: matchedTreasury,
    };
  });
}
