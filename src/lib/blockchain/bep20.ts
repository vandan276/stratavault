import { Interface, JsonRpcProvider } from "ethers";
import { getEnv } from "@/lib/env";
import { Decimal, fromTokenBaseUnits } from "@/lib/math/decimal";
import { normalizeBep20Address } from "@/lib/blockchain/address";

const ERC20_TRANSFER_ABI = [
  "event Transfer(address indexed from, address indexed to, uint256 value)",
];
const erc20Interface = new Interface(ERC20_TRANSFER_ABI);
const TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

export interface OnChainTransferVerification {
  found: boolean;
  succeeded: boolean;
  network: "BEP20" | "TRC20";
  txHash: string;
  blockNumber: number | null;
  blockTimestamp: Date | null;
  confirmations: number;
  contractAddress: string | null;
  contractMatched: boolean;
  fromAddress: string | null;
  toAddress: string | null;
  destinationMatched: boolean;
  amount: Decimal | null;
  rawPayload: Record<string, unknown>;
  errorReason?: string;
}

export interface Bep20RpcAdapter {
  getTransactionReceipt(txHash: string): Promise<{
    status: number | null;
    blockNumber: number;
    logs: ReadonlyArray<{
      address: string;
      topics: ReadonlyArray<string>;
      data: string;
    }>;
  } | null>;
  getBlockNumber(): Promise<number>;
  getBlockTimestamp(blockNumber: number): Promise<Date | null>;
}

function createDefaultBep20Adapter(): Bep20RpcAdapter {
  const env = getEnv();
  const provider = new JsonRpcProvider(env.BSC_RPC_URL, env.BSC_CHAIN_ID, {
    staticNetwork: true,
  });
  return {
    async getTransactionReceipt(txHash: string) {
      const receipt = await provider.getTransactionReceipt(txHash);
      if (!receipt) return null;
      return {
        status: receipt.status,
        blockNumber: receipt.blockNumber,
        logs: receipt.logs.map((l) => ({
          address: l.address,
          topics: l.topics,
          data: l.data,
        })),
      };
    },
    async getBlockNumber() {
      return provider.getBlockNumber();
    },
    async getBlockTimestamp(blockNumber: number) {
      const block = await provider.getBlock(blockNumber);
      return block ? new Date(block.timestamp * 1000) : null;
    },
  };
}

export async function verifyBep20UsdtTransfer(
  txHash: string,
  expectedToAddress: string,
  expectedContractAddress?: string,
  adapter: Bep20RpcAdapter = createDefaultBep20Adapter()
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

  if (receipt.status !== 1) {
    return {
      found: true,
      succeeded: false,
      network: "BEP20",
      txHash,
      blockNumber: receipt.blockNumber,
      blockTimestamp,
      confirmations,
      contractAddress: null,
      contractMatched: false,
      fromAddress: null,
      toAddress: null,
      destinationMatched: false,
      amount: null,
      rawPayload: { status: receipt.status, blockNumber: receipt.blockNumber },
      errorReason: "On-chain transaction reverted (status !== 1).",
    };
  }

  // Inspect Transfer logs
  const transferLogs = receipt.logs.filter(
    (l) => l.topics[0]?.toLowerCase() === TRANSFER_TOPIC
  );

  for (const log of transferLogs) {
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
      const amount = fromTokenBaseUnits(rawValue, 18);

      const contractMatched = logContract === targetContract;
      const destinationMatched = toAddr === targetTo;

      if (contractMatched && destinationMatched) {
        return {
          found: true,
          succeeded: true,
          network: "BEP20",
          txHash,
          blockNumber: receipt.blockNumber,
          blockTimestamp,
          confirmations,
          contractAddress: logContract,
          contractMatched: true,
          fromAddress: fromAddr,
          toAddress: toAddr,
          destinationMatched: true,
          amount,
          rawPayload: {
            blockNumber: receipt.blockNumber,
            confirmations,
            contract: logContract,
            from: fromAddr,
            to: toAddr,
            rawUnits: rawValue.toString(),
          },
        };
      }
    } catch {
      // Continue inspecting remaining logs
    }
  }

  // If Transfer logs existed but none matched expected contract + destination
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
    blockTimestamp,
    confirmations,
    contractAddress: mismatchContract,
    contractMatched: mismatchContract === targetContract,
    fromAddress: null,
    toAddress: mismatchTo,
    destinationMatched: mismatchTo === targetTo,
    amount: null,
    rawPayload: { blockNumber: receipt.blockNumber, logsCount: receipt.logs.length },
    errorReason:
      mismatchContract && mismatchContract !== targetContract
        ? `Token contract mismatch: expected ${targetContract}, observed ${mismatchContract}.`
        : `No matching USDT BEP20 transfer to deposit address ${targetTo}.`,
  };
}
