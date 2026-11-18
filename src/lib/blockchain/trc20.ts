import { getEnv } from "@/lib/env";
import { fromTokenBaseUnits } from "@/lib/math/decimal";
import { isValidTrc20Address, tronHexToBase58 } from "@/lib/blockchain/address";
import type {
  OnChainTransferVerification,
  ScannedTransferEvent,
} from "@/lib/blockchain/bep20";

export interface TronGridTxInfo {
  id?: string;
  blockNumber?: number;
  blockTimeStamp?: number;
  receipt?: { result?: string };
  log?: Array<{
    address: string;
    topics: string[];
    data: string;
  }>;
}

export interface TronGridEventItem {
  transaction_id: string;
  block_number: number;
  block_timestamp: number;
  event_index: number;
  contract_address?: string;
  result?: {
    from?: string;
    to?: string;
    value?: string;
  };
}

export interface Trc20RpcAdapter {
  getTransactionInfo(txHash: string): Promise<TronGridTxInfo | null>;
  getNowBlockNumber(): Promise<number>;
  getBlockHeader?(blockNumber: number): Promise<{ blockId: string; timestampMs: number } | null>;
  getContractTransferEvents?(opts: {
    contractAddress: string;
    minBlockTimestamp?: number;
    limit?: number;
  }): Promise<ReadonlyArray<TronGridEventItem>>;
}

const TRC20_TRANSFER_TOPIC =
  "ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

function normalizeTronResultAddress(raw: string): string | null {
  const clean = raw.trim();
  if (!clean) return null;
  if (isValidTrc20Address(clean)) return clean;
  if (/^(0x)?[0-9a-fA-F]{40}$/.test(clean) || /^41[0-9a-fA-F]{40}$/.test(clean)) {
    try {
      return tronHexToBase58(clean);
    } catch {
      return null;
    }
  }
  return null;
}

export function createTrc20Adapter(config?: {
  rpcUrl?: string;
  rpcFallbackUrl?: string;
  apiKey?: string;
}): Trc20RpcAdapter {
  const env = getEnv();
  const urls = [config?.rpcUrl || env.TRON_RPC_URL];
  const fallback = config?.rpcFallbackUrl ?? env.TRON_RPC_FALLBACK_URL;
  if (fallback && fallback !== urls[0]) urls.push(fallback);

  const apiKey = config?.apiKey ?? env.TRON_API_KEY;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (apiKey) {
    headers["TRON-PRO-API-KEY"] = apiKey;
  }

  async function postJson<T>(path: string, body?: unknown): Promise<T> {
    let lastErr: unknown;
    for (const base of urls) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await fetch(`${base.replace(/\/+$/, "")}${path}`, {
            method: "POST",
            headers,
            body: body ? JSON.stringify(body) : undefined,
          });
          if (!res.ok) {
            throw new Error(`Tron RPC ${path} returned HTTP ${res.status}`);
          }
          return (await res.json()) as T;
        } catch (err) {
          lastErr = err;
          if (attempt === 0) await new Promise((r) => setTimeout(r, 250));
        }
      }
    }
    throw lastErr;
  }

  async function getJson<T>(path: string): Promise<T> {
    let lastErr: unknown;
    for (const base of urls) {
      try {
        const res = await fetch(`${base.replace(/\/+$/, "")}${path}`, {
          method: "GET",
          headers,
        });
        if (!res.ok) {
          throw new Error(`Tron REST ${path} returned HTTP ${res.status}`);
        }
        return (await res.json()) as T;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr;
  }

  return {
    async getTransactionInfo(txHash: string) {
      try {
        const json = await postJson<TronGridTxInfo>("/wallet/gettransactioninfobyid", {
          value: txHash,
        });
        if (!json || !json.id) return null;
        return json;
      } catch {
        return null;
      }
    },
    async getNowBlockNumber() {
      const json = await postJson<{
        block_header?: { raw_data?: { number?: number } };
      }>("/wallet/getnowblock");
      return json.block_header?.raw_data?.number ?? 0;
    },
    async getBlockHeader(blockNumber: number) {
      const json = await postJson<{
        blockID?: string;
        block_header?: { raw_data?: { timestamp?: number } };
      }>("/wallet/getblockbynum", { num: blockNumber });
      if (!json?.blockID) return null;
      return {
        blockId: json.blockID,
        timestampMs: json.block_header?.raw_data?.timestamp ?? Date.now(),
      };
    },
    async getContractTransferEvents(opts) {
      const params = new URLSearchParams({
        event_name: "Transfer",
        only_confirmed: "false",
        limit: String(opts.limit ?? 100),
      });
      if (opts.minBlockTimestamp && opts.minBlockTimestamp > 0) {
        params.set("min_block_timestamp", String(opts.minBlockTimestamp));
      }
      const json = await getJson<{ data?: TronGridEventItem[] }>(
        `/v1/contracts/${encodeURIComponent(opts.contractAddress)}/events?${params.toString()}`
      );
      return json.data ?? [];
    },
  };
}

export async function checkTrc20RpcHealth(rpcUrl?: string, apiKey?: string) {
  const start = Date.now();
  try {
    const adapter = createTrc20Adapter({ rpcUrl, rpcFallbackUrl: "", apiKey });
    const blockNumber = await adapter.getNowBlockNumber();
    return {
      healthy: blockNumber > 0,
      blockNumber,
      latencyMs: Date.now() - start,
      error: null as string | null,
    };
  } catch (err) {
    return {
      healthy: false,
      blockNumber: 0,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : "Tron RPC check failed",
    };
  }
}

export async function verifyTrc20UsdtTransfer(
  txHash: string,
  expectedToAddress: string,
  expectedContractAddress?: string,
  adapter: Trc20RpcAdapter = createTrc20Adapter(),
  decimals = 6
): Promise<OnChainTransferVerification> {
  const env = getEnv();
  const targetContract = (expectedContractAddress ?? env.USDT_TRC20_CONTRACT).trim();
  const targetTo = expectedToAddress.trim();

  if (!isValidTrc20Address(targetTo)) {
    throw new Error(`Invalid target TRC20 address: ${targetTo}`);
  }

  const info = await adapter.getTransactionInfo(txHash);
  if (!info || !info.blockNumber) {
    return {
      found: false,
      succeeded: false,
      network: "TRC20",
      txHash,
      blockNumber: null,
      blockHash: null,
      blockTimestamp: null,
      confirmations: 0,
      contractAddress: null,
      contractMatched: false,
      fromAddress: null,
      toAddress: null,
      destinationMatched: false,
      amount: null,
      rawPayload: {},
      errorReason: "Transaction not found or not yet finalized in a TRON block.",
    };
  }

  const nowBlock = await adapter.getNowBlockNumber();
  const confirmations = Math.max(0, nowBlock - info.blockNumber + 1);
  const blockTimestamp = info.blockTimeStamp ? new Date(info.blockTimeStamp) : null;
  const header = adapter.getBlockHeader
    ? await adapter.getBlockHeader(info.blockNumber).catch(() => null)
    : null;
  const blockHash = header?.blockId ?? null;

  if (info.receipt?.result && info.receipt.result !== "SUCCESS") {
    return {
      found: true,
      succeeded: false,
      network: "TRC20",
      txHash,
      blockNumber: info.blockNumber,
      blockHash,
      blockTimestamp,
      confirmations,
      contractAddress: null,
      contractMatched: false,
      fromAddress: null,
      toAddress: null,
      destinationMatched: false,
      amount: null,
      rawPayload: { receipt: info.receipt, blockNumber: info.blockNumber, blockHash },
      errorReason: `TRON contract execution failed: ${info.receipt.result}`,
    };
  }

  const logs = info.log ?? [];
  let observedContract: string | null = null;
  let observedTo: string | null = null;

  for (let i = 0; i < logs.length; i++) {
    const log = logs[i]!;
    const topic0 = log.topics[0]?.toLowerCase().replace(/^0x/, "");
    if (topic0 !== TRC20_TRANSFER_TOPIC || log.topics.length < 3) continue;

    try {
      const logContractBase58 = tronHexToBase58(log.address);
      const fromHex = log.topics[1]!.slice(-40);
      const toHex = log.topics[2]!.slice(-40);
      const fromAddr = tronHexToBase58(fromHex);
      const toAddr = tronHexToBase58(toHex);
      const rawAmount = BigInt("0x" + (log.data || "0"));
      const amount = fromTokenBaseUnits(rawAmount, decimals);

      observedContract = logContractBase58;
      observedTo = toAddr;

      if (logContractBase58 === targetContract && toAddr === targetTo) {
        return {
          found: true,
          succeeded: true,
          network: "TRC20",
          txHash,
          blockNumber: info.blockNumber,
          blockHash,
          blockTimestamp,
          logIndex: i,
          confirmations,
          contractAddress: logContractBase58,
          contractMatched: true,
          fromAddress: fromAddr,
          toAddress: toAddr,
          destinationMatched: true,
          amount,
          rawAmountBaseUnits: rawAmount.toString(),
          rawPayload: {
            blockNumber: info.blockNumber,
            blockHash,
            confirmations,
            contract: logContractBase58,
            from: fromAddr,
            to: toAddr,
            rawUnits: rawAmount.toString(),
            logIndex: i,
          },
        };
      }
    } catch {
      // skip malformed log
    }
  }

  return {
    found: true,
    succeeded: false,
    network: "TRC20",
    txHash,
    blockNumber: info.blockNumber,
    blockHash,
    blockTimestamp,
    confirmations,
    contractAddress: observedContract,
    contractMatched: observedContract === targetContract,
    fromAddress: null,
    toAddress: observedTo,
    destinationMatched: observedTo === targetTo,
    amount: null,
    rawPayload: { blockNumber: info.blockNumber, blockHash, logsCount: logs.length },
    errorReason:
      observedContract && observedContract !== targetContract
        ? `Token contract mismatch: expected ${targetContract}, observed ${observedContract}.`
        : `No matching USDT TRC20 transfer to deposit address ${targetTo}.`,
  };
}

export async function scanTrc20TransferEvents(
  input: {
    contractAddress: string;
    decimals?: number;
    monitoredAddresses: ReadonlyArray<string>;
    lastScannedBlock: number;
    expectedLastBlockHash?: string | null;
    batchSize?: number;
    reorgRollbackBlocks?: number;
  },
  adapter: Trc20RpcAdapter = createTrc20Adapter()
): Promise<{
  latestBlock: number;
  fromBlock: number;
  scannedToBlock: number;
  scannedBlockHash: string | null;
  reorgDetected: boolean;
  reorgRollbackToBlock: number | null;
  events: ScannedTransferEvent[];
}> {
  if (!adapter.getContractTransferEvents) {
    throw new Error("TRC20 RPC adapter does not implement getContractTransferEvents.");
  }

  const targetContract = input.contractAddress.trim();
  const decimals = input.decimals ?? 6;
  const reorgRollbackBlocks = input.reorgRollbackBlocks ?? 6;
  const monitoredSet = new Set(input.monitoredAddresses.map((a) => a.trim()));

  const latestBlock = await adapter.getNowBlockNumber();

  let effectiveLastScanned = input.lastScannedBlock;
  let reorgDetected = false;
  let reorgRollbackToBlock: number | null = null;

  if (
    effectiveLastScanned > 0 &&
    input.expectedLastBlockHash &&
    adapter.getBlockHeader
  ) {
    const header = await adapter.getBlockHeader(effectiveLastScanned).catch(() => null);
    if (header && header.blockId !== input.expectedLastBlockHash) {
      reorgDetected = true;
      reorgRollbackToBlock = Math.max(0, effectiveLastScanned - reorgRollbackBlocks);
      effectiveLastScanned = reorgRollbackToBlock;
    }
  }

  const fromBlock =
    effectiveLastScanned <= 0
      ? Math.max(1, latestBlock - 20)
      : effectiveLastScanned + 1;

  const headHeader = adapter.getBlockHeader
    ? await adapter.getBlockHeader(latestBlock).catch(() => null)
    : null;

  if (fromBlock > latestBlock || monitoredSet.size === 0) {
    return {
      latestBlock,
      fromBlock,
      scannedToBlock: effectiveLastScanned > 0 ? effectiveLastScanned : latestBlock,
      scannedBlockHash: headHeader?.blockId ?? null,
      reorgDetected,
      reorgRollbackToBlock,
      events: [],
    };
  }

  const checkpointHeader =
    effectiveLastScanned > 0 && adapter.getBlockHeader
      ? await adapter.getBlockHeader(effectiveLastScanned).catch(() => null)
      : null;

  const rawEvents = await adapter.getContractTransferEvents({
    contractAddress: targetContract,
    minBlockTimestamp: checkpointHeader?.timestampMs,
    limit: 200,
  });

  const events: ScannedTransferEvent[] = [];
  const receiptCache = new Map<string, boolean>();
  let maxBlockSeen = effectiveLastScanned > 0 ? effectiveLastScanned : latestBlock;

  for (const item of rawEvents) {
    if (item.block_number < fromBlock) continue;
    if (item.contract_address && item.contract_address !== targetContract) continue;

    const toAddr = item.result?.to ? normalizeTronResultAddress(item.result.to) : null;
    const fromAddr = item.result?.from ? normalizeTronResultAddress(item.result.from) : null;
    const rawValueStr = item.result?.value;
    if (!toAddr || !fromAddr || !rawValueStr) continue;
    if (!monitoredSet.has(toAddr)) continue;

    // Independently verify execution receipt === SUCCESS on TRON full node
    let verified = receiptCache.get(item.transaction_id);
    if (verified === undefined) {
      const info = await adapter.getTransactionInfo(item.transaction_id);
      verified = Boolean(
        info &&
          info.blockNumber &&
          (!info.receipt?.result || info.receipt.result === "SUCCESS")
      );
      receiptCache.set(item.transaction_id, verified);
    }
    if (!verified) continue;

    const rawAmount = BigInt(rawValueStr);
    const amount = fromTokenBaseUnits(rawAmount, decimals);
    const confirmations = Math.max(0, latestBlock - item.block_number + 1);
    if (item.block_number > maxBlockSeen) maxBlockSeen = item.block_number;

    events.push({
      network: "TRC20",
      txHash: item.transaction_id,
      logIndex: item.event_index ?? 0,
      blockNumber: item.block_number,
      blockHash: null,
      blockTimestamp: item.block_timestamp ? new Date(item.block_timestamp) : null,
      confirmations,
      contractAddress: targetContract,
      fromAddress: fromAddr,
      toAddress: toAddr,
      amount,
      rawAmountBaseUnits: rawAmount.toString(),
      rawPayload: {
        blockNumber: item.block_number,
        eventIndex: item.event_index ?? 0,
        rawUnits: rawAmount.toString(),
        contract: targetContract,
      },
    });
  }

  const scannedToBlock = Math.max(maxBlockSeen, latestBlock);
  const scannedHeader = adapter.getBlockHeader
    ? await adapter.getBlockHeader(scannedToBlock).catch(() => null)
    : headHeader;

  return {
    latestBlock,
    fromBlock,
    scannedToBlock,
    scannedBlockHash: scannedHeader?.blockId ?? null,
    reorgDetected,
    reorgRollbackToBlock,
    events,
  };
}
