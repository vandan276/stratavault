import { Interface, JsonRpcProvider } from "ethers";
import { getEnv } from "@/lib/env";
import { Decimal, fromTokenBaseUnits } from "@/lib/math/decimal";
import { normalizeBep20Address } from "@/lib/blockchain/address";

const ERC20_TRANSFER_ABI = [
  "event Transfer(address indexed from, address indexed to, uint256 value)",
];
const erc20Interface = new Interface(ERC20_TRANSFER_ABI);
export const ERC20_TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

export interface OnChainTransferVerification {
  found: boolean;
  succeeded: boolean;
  network: "BEP20" | "TRC20";
  txHash: string;
  blockNumber: number | null;
  blockHash?: string | null;
  blockTimestamp: Date | null;
  logIndex?: number;
  confirmations: number;
  contractAddress: string | null;
  contractMatched: boolean;
  fromAddress: string | null;
  toAddress: string | null;
  destinationMatched: boolean;
  amount: Decimal | null;
  rawAmountBaseUnits?: string | null;
  rawPayload: Record<string, unknown>;
  errorReason?: string;
}

export interface ScannedTransferEvent {
  network: "BEP20" | "TRC20";
  txHash: string;
  logIndex: number;
  blockNumber: number;
  blockHash: string | null;
  blockTimestamp: Date | null;
  confirmations: number;
  contractAddress: string;
  fromAddress: string;
  toAddress: string;
  amount: Decimal;
  rawAmountBaseUnits: string;
  rawPayload: Record<string, unknown>;
}

export interface Bep20RpcLog {
  transactionHash: string;
  index?: number;
  blockNumber: number;
  blockHash?: string;
  address: string;
  topics: ReadonlyArray<string>;
  data: string;
}

export interface Bep20RpcAdapter {
  getTransactionReceipt(txHash: string): Promise<{
    status: number | null;
    blockNumber: number;
    blockHash?: string;
    logs: ReadonlyArray<{
      index?: number;
      address: string;
      topics: ReadonlyArray<string>;
      data: string;
    }>;
  } | null>;
  getBlockNumber(): Promise<number>;
  getBlockTimestamp(blockNumber: number): Promise<Date | null>;
  getBlockHash?(blockNumber: number): Promise<string | null>;
  getLogs?(filter: {
    address: string;
    topics: string[];
    fromBlock: number;
    toBlock: number;
  }): Promise<ReadonlyArray<Bep20RpcLog>>;
}

async function withRpcRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}

export function createBep20Adapter(config?: {
  rpcUrl?: string;
  rpcFallbackUrl?: string;
  chainId?: number;
}): Bep20RpcAdapter {
  const env = getEnv();
  const primaryUrl = config?.rpcUrl || env.BSC_RPC_URL;
  const fallbackUrl = config?.rpcFallbackUrl ?? env.BSC_RPC_FALLBACK_URL;
  const chainId = config?.chainId || env.BSC_CHAIN_ID;

  const makeProvider = (url: string) =>
    new JsonRpcProvider(url, chainId, { staticNetwork: true });

  const providers = [makeProvider(primaryUrl)];
  if (fallbackUrl && fallbackUrl !== primaryUrl) {
    providers.push(makeProvider(fallbackUrl));
  }

  async function runAcrossProviders<T>(op: (p: JsonRpcProvider) => Promise<T>): Promise<T> {
    let lastError: unknown;
    for (const p of providers) {
      try {
        return await withRpcRetry(() => op(p), 1);
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError;
  }

  return {
    async getTransactionReceipt(txHash: string) {
      return runAcrossProviders(async (provider) => {
        const receipt = await provider.getTransactionReceipt(txHash);
        if (!receipt) return null;
        return {
          status: receipt.status,
          blockNumber: receipt.blockNumber,
          blockHash: receipt.blockHash,
          logs: receipt.logs.map((l) => ({
            index: l.index,
            address: l.address,
            topics: l.topics,
            data: l.data,
          })),
        };
      });
    },
    async getBlockNumber() {
      return runAcrossProviders((provider) => provider.getBlockNumber());
    },
    async getBlockTimestamp(blockNumber: number) {
      return runAcrossProviders(async (provider) => {
        const block = await provider.getBlock(blockNumber);
        return block ? new Date(block.timestamp * 1000) : null;
      });
    },
    async getBlockHash(blockNumber: number) {
      return runAcrossProviders(async (provider) => {
        const block = await provider.getBlock(blockNumber);
        return block ? block.hash : null;
      });
    },
    async getLogs(filter) {
      return runAcrossProviders(async (provider) => {
        const logs = await provider.getLogs({
          address: filter.address,
          topics: filter.topics,
          fromBlock: filter.fromBlock,
          toBlock: filter.toBlock,
        });
        return logs.map((l) => ({
          transactionHash: l.transactionHash,
          index: l.index,
          blockNumber: l.blockNumber,
          blockHash: l.blockHash,
          address: l.address,
          topics: l.topics,
          data: l.data,
        }));
      });
    },
  };
}

export async function checkBep20RpcHealth(rpcUrl?: string, chainId?: number) {
  const start = Date.now();
  try {
    const adapter = createBep20Adapter({ rpcUrl, rpcFallbackUrl: "", chainId });
    const blockNumber = await adapter.getBlockNumber();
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
      error: err instanceof Error ? err.message : "RPC check failed",
    };
  }
}

export async function verifyBep20UsdtTransfer(
  txHash: string,
  expectedToAddress: string,
  expectedContractAddress?: string,
  adapter: Bep20RpcAdapter = createBep20Adapter(),
  decimals = 18
): Promise<OnChainTransferVerification> {
  const env = getEnv();
  const targetContract = normalizeBep20Address(
    expectedContractAddress ?? env.USDT_BEP20_CONTRACT
  );
  const targetTo = normalizeBep20Address(expectedToAddress);

  const receipt = await adapter.getTransactionReceipt(txHash);
  if (!receipt) {
    return {
      found: false,
      succeeded: false,
      network: "BEP20",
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
      errorReason: "Transaction receipt not found on BNB Smart Chain.",
    };
  }

  const currentBlock = await adapter.getBlockNumber();
  const confirmations = Math.max(0, currentBlock - receipt.blockNumber + 1);
  const blockTimestamp = await adapter.getBlockTimestamp(receipt.blockNumber);
  const blockHash =
    receipt.blockHash ??
    (adapter.getBlockHash ? await adapter.getBlockHash(receipt.blockNumber) : null);

  if (receipt.status !== 1) {
    return {
      found: true,
      succeeded: false,
      network: "BEP20",
      txHash,
      blockNumber: receipt.blockNumber,
      blockHash,
      blockTimestamp,
      confirmations,
      contractAddress: null,
      contractMatched: false,
      fromAddress: null,
      toAddress: null,
      destinationMatched: false,
      amount: null,
      rawPayload: { status: receipt.status, blockNumber: receipt.blockNumber, blockHash },
      errorReason: "On-chain transaction reverted (status !== 1).",
    };
  }

  const transferLogs = receipt.logs.filter(
    (l) => l.topics[0]?.toLowerCase() === ERC20_TRANSFER_TOPIC
  );

  for (let i = 0; i < transferLogs.length; i++) {
    const log = transferLogs[i]!;
    try {
      const parsed = erc20Interface.parseLog({
        topics: [...log.topics],
        data: log.data,
      });
      if (!parsed) continue;
      const logContract = normalizeBep20Address(log.address);
      const fromAddr = normalizeBep20Address(String(parsed.args[0]));
      const toAddr = normalizeBep20Address(String(parsed.args[1]));
      const rawValue = BigInt(parsed.args[2].toString());
      const amount = fromTokenBaseUnits(rawValue, decimals);

      const contractMatched = logContract === targetContract;
      const destinationMatched = toAddr === targetTo;

      if (contractMatched && destinationMatched) {
        return {
          found: true,
          succeeded: true,
          network: "BEP20",
          txHash,
          blockNumber: receipt.blockNumber,
          blockHash,
          blockTimestamp,
          logIndex: log.index ?? i,
          confirmations,
          contractAddress: logContract,
          contractMatched: true,
          fromAddress: fromAddr,
          toAddress: toAddr,
          destinationMatched: true,
          amount,
          rawAmountBaseUnits: rawValue.toString(),
          rawPayload: {
            blockNumber: receipt.blockNumber,
            blockHash,
            confirmations,
            contract: logContract,
            from: fromAddr,
            to: toAddr,
            rawUnits: rawValue.toString(),
            logIndex: log.index ?? i,
          },
        };
      }
    } catch {
      // Continue inspecting remaining logs
    }
  }

  const firstTransfer = transferLogs[0];
  let mismatchContract: string | null = null;
  let mismatchTo: string | null = null;
  if (firstTransfer) {
    try {
      mismatchContract = normalizeBep20Address(firstTransfer.address);
      const p = erc20Interface.parseLog({
        topics: [...firstTransfer.topics],
        data: firstTransfer.data,
      });
      if (p) mismatchTo = normalizeBep20Address(String(p.args[1]));
    } catch {
      // ignore
    }
  }

  return {
    found: true,
    succeeded: false,
    network: "BEP20",
    txHash,
    blockNumber: receipt.blockNumber,
    blockHash,
    blockTimestamp,
    confirmations,
    contractAddress: mismatchContract,
    contractMatched: mismatchContract === targetContract,
    fromAddress: null,
    toAddress: mismatchTo,
    destinationMatched: mismatchTo === targetTo,
    amount: null,
    rawPayload: { blockNumber: receipt.blockNumber, blockHash, logsCount: receipt.logs.length },
    errorReason:
      mismatchContract && mismatchContract !== targetContract
        ? `Token contract mismatch: expected ${targetContract}, observed ${mismatchContract}.`
        : `No matching USDT BEP20 transfer to deposit address ${targetTo}.`,
  };
}

export async function scanBep20BlockRange(
  input: {
    contractAddress: string;
    decimals?: number;
    monitoredAddresses: ReadonlyArray<string>;
    lastScannedBlock: number;
    expectedLastBlockHash?: string | null;
    batchSize?: number;
    reorgRollbackBlocks?: number;
  },
  adapter: Bep20RpcAdapter = createBep20Adapter()
): Promise<{
  latestBlock: number;
  fromBlock: number;
  scannedToBlock: number;
  scannedBlockHash: string | null;
  reorgDetected: boolean;
  reorgRollbackToBlock: number | null;
  events: ScannedTransferEvent[];
}> {
  if (!adapter.getLogs) {
    throw new Error("BEP20 RPC adapter does not implement getLogs.");
  }

  const targetContract = normalizeBep20Address(input.contractAddress);
  const decimals = input.decimals ?? 18;
  const batchSize = input.batchSize ?? 50;
  const reorgRollbackBlocks = input.reorgRollbackBlocks ?? 6;
  const monitoredSet = new Set(
    input.monitoredAddresses.map((addr) => normalizeBep20Address(addr))
  );

  const latestBlock = await adapter.getBlockNumber();

  // Check for chain reorganization at lastScannedBlock
  let effectiveLastScanned = input.lastScannedBlock;
  let reorgDetected = false;
  let reorgRollbackToBlock: number | null = null;

  if (
    effectiveLastScanned > 0 &&
    input.expectedLastBlockHash &&
    adapter.getBlockHash
  ) {
    const chainHashAtCheckpoint = await adapter.getBlockHash(effectiveLastScanned);
    if (
      chainHashAtCheckpoint &&
      chainHashAtCheckpoint.toLowerCase() !== input.expectedLastBlockHash.toLowerCase()
    ) {
      reorgDetected = true;
      reorgRollbackToBlock = Math.max(0, effectiveLastScanned - reorgRollbackBlocks);
      effectiveLastScanned = reorgRollbackToBlock;
    }
  }

  // First-time cold start initializes cursor near chain head rather than genesis block 0
  const fromBlock =
    effectiveLastScanned <= 0
      ? Math.max(1, latestBlock - Math.min(batchSize, 10))
      : effectiveLastScanned + 1;

  if (fromBlock > latestBlock || monitoredSet.size === 0) {
    const headHash = adapter.getBlockHash ? await adapter.getBlockHash(latestBlock) : null;
    return {
      latestBlock,
      fromBlock,
      scannedToBlock: effectiveLastScanned > 0 ? effectiveLastScanned : latestBlock,
      scannedBlockHash: headHash,
      reorgDetected,
      reorgRollbackToBlock,
      events: [],
    };
  }

  const scannedToBlock = Math.min(latestBlock, fromBlock + batchSize - 1);
  const logs = await adapter.getLogs({
    address: targetContract,
    topics: [ERC20_TRANSFER_TOPIC],
    fromBlock,
    toBlock: scannedToBlock,
  });

  const blockTimestampCache = new Map<number, Date | null>();
  const receiptCache = new Map<string, boolean>();
  const events: ScannedTransferEvent[] = [];

  for (const log of logs) {
    try {
      const parsed = erc20Interface.parseLog({
        topics: [...log.topics],
        data: log.data,
      });
      if (!parsed) continue;
      const toAddr = normalizeBep20Address(String(parsed.args[1]));
      if (!monitoredSet.has(toAddr)) continue;

      // Verify transaction receipt status === 1 independently before emitting
      let receiptOk = receiptCache.get(log.transactionHash);
      if (receiptOk === undefined) {
        const receipt = await adapter.getTransactionReceipt(log.transactionHash);
        receiptOk = Boolean(receipt && receipt.status === 1);
        receiptCache.set(log.transactionHash, receiptOk);
      }
      if (!receiptOk) continue;

      let blockTs = blockTimestampCache.get(log.blockNumber);
      if (blockTs === undefined) {
        blockTs = await adapter.getBlockTimestamp(log.blockNumber);
        blockTimestampCache.set(log.blockNumber, blockTs);
      }

      const fromAddr = normalizeBep20Address(String(parsed.args[0]));
      const rawValue = BigInt(parsed.args[2].toString());
      const amount = fromTokenBaseUnits(rawValue, decimals);
      const confirmations = Math.max(0, latestBlock - log.blockNumber + 1);

      events.push({
        network: "BEP20",
        txHash: log.transactionHash,
        logIndex: log.index ?? 0,
        blockNumber: log.blockNumber,
        blockHash: log.blockHash ?? null,
        blockTimestamp: blockTs,
        confirmations,
        contractAddress: normalizeBep20Address(log.address),
        fromAddress: fromAddr,
        toAddress: toAddr,
        amount,
        rawAmountBaseUnits: rawValue.toString(),
        rawPayload: {
          blockNumber: log.blockNumber,
          blockHash: log.blockHash ?? null,
          logIndex: log.index ?? 0,
          rawUnits: rawValue.toString(),
        },
      });
    } catch {
      // ignore unparseable logs
    }
  }

  const scannedBlockHash = adapter.getBlockHash
    ? await adapter.getBlockHash(scannedToBlock)
    : null;

  return {
    latestBlock,
    fromBlock,
    scannedToBlock,
    scannedBlockHash,
    reorgDetected,
    reorgRollbackToBlock,
    events,
  };
}
