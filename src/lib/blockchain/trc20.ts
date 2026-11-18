import { getEnv } from "@/lib/env";
import { fromTokenBaseUnits } from "@/lib/math/decimal";
import { isValidTrc20Address, tronHexToBase58 } from "@/lib/blockchain/address";
import type { OnChainTransferVerification } from "@/lib/blockchain/bep20";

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

export interface Trc20RpcAdapter {
  getTransactionInfo(txHash: string): Promise<TronGridTxInfo | null>;
  getNowBlockNumber(): Promise<number>;
}

const TRC20_TRANSFER_TOPIC =
  "ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

function createDefaultTrc20Adapter(): Trc20RpcAdapter {
  const env = getEnv();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (env.TRON_API_KEY) {
    headers["TRON-PRO-API-KEY"] = env.TRON_API_KEY;
  }

  return {
    async getTransactionInfo(txHash: string) {
      const res = await fetch(`${env.TRON_RPC_URL}/wallet/gettransactioninfobyid`, {
        method: "POST",
        headers,
        body: JSON.stringify({ value: txHash }),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as TronGridTxInfo;
      if (!json || !json.id) return null;
      return json;
    },
    async getNowBlockNumber() {
      const res = await fetch(`${env.TRON_RPC_URL}/wallet/getnowblock`, {
        method: "POST",
        headers,
      });
      if (!res.ok) {
        throw new Error(`TronGrid getnowblock failed: HTTP ${res.status}`);
      }
      const json = (await res.json()) as {
        block_header?: { raw_data?: { number?: number } };
      };
      return json.block_header?.raw_data?.number ?? 0;
    },
  };
}

export async function verifyTrc20UsdtTransfer(
  txHash: string,
  expectedToAddress: string,
  expectedContractAddress?: string,
  adapter: Trc20RpcAdapter = createDefaultTrc20Adapter()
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

  if (info.receipt?.result && info.receipt.result !== "SUCCESS") {
    return {
      found: true,
      succeeded: false,
      network: "TRC20",
      txHash,
      blockNumber: info.blockNumber,
      blockTimestamp,
      confirmations,
      contractAddress: null,
      contractMatched: false,
      fromAddress: null,
      toAddress: null,
      destinationMatched: false,
      amount: null,
      rawPayload: { receipt: info.receipt, blockNumber: info.blockNumber },
      errorReason: `TRON contract execution failed: ${info.receipt.result}`,
    };
  }

  const logs = info.log ?? [];
  let observedContract: string | null = null;
  let observedTo: string | null = null;

  for (const log of logs) {
    const topic0 = log.topics[0]?.toLowerCase().replace(/^0x/, "");
    if (topic0 !== TRC20_TRANSFER_TOPIC || log.topics.length < 3) continue;

    try {
      const logContractBase58 = tronHexToBase58(log.address);
      const fromHex = log.topics[1]!.slice(-40);
      const toHex = log.topics[2]!.slice(-40);
      const fromAddr = tronHexToBase58(fromHex);
      const toAddr = tronHexToBase58(toHex);
      const rawAmount = BigInt("0x" + (log.data || "0"));
      const amount = fromTokenBaseUnits(rawAmount, 6);

      observedContract = logContractBase58;
      observedTo = toAddr;

      if (logContractBase58 === targetContract && toAddr === targetTo) {
        return {
          found: true,
          succeeded: true,
          network: "TRC20",
          txHash,
          blockNumber: info.blockNumber,
          blockTimestamp,
          confirmations,
          contractAddress: logContractBase58,
          contractMatched: true,
          fromAddress: fromAddr,
          toAddress: toAddr,
          destinationMatched: true,
          amount,
          rawPayload: {
            blockNumber: info.blockNumber,
            confirmations,
            contract: logContractBase58,
            from: fromAddr,
            to: toAddr,
            rawUnits: rawAmount.toString(),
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
    blockTimestamp,
    confirmations,
    contractAddress: observedContract,
    contractMatched: observedContract === targetContract,
    fromAddress: null,
    toAddress: observedTo,
    destinationMatched: observedTo === targetTo,
    amount: null,
    rawPayload: { blockNumber: info.blockNumber, logsCount: logs.length },
    errorReason:
      observedContract && observedContract !== targetContract
        ? `Token contract mismatch: expected ${targetContract}, observed ${observedContract}.`
        : `No matching USDT TRC20 transfer to deposit address ${targetTo}.`,
  };
}
