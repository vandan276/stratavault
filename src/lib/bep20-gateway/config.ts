import { ethers } from "ethers";
import { getEnv } from "@/lib/env";

export const BSC_MAINNET_CHAIN_ID = 56;
export const OFFICIAL_BSC_USDT_CONTRACT =
  "0x55d398326f99059fF775485246999027B3197955";
export const BSC_USDT_DECIMALS = 18;
export const BSC_REQUIRED_CONFIRMATIONS = 15;
export const DEFAULT_SESSION_MINUTES = 10;

export const ERC20_USDT_ABI = [
  "event Transfer(address indexed from, address indexed to, uint256 value)",
  "function balanceOf(address owner) view returns (uint256)",
  "function decimals() view returns (uint8)",
  "function transfer(address to, uint256 value) returns (bool)",
] as const;

export const ERC20_TRANSFER_TOPIC = ethers.id("Transfer(address,address,uint256)");

export const LOG_CAPABLE_BSC_RPCS = [
  "https://bsc-rpc.publicnode.com",
  "https://bsc.drpc.org",
  "https://bsc-dataseed.binance.org",
  "https://bsc-dataseed1.defibit.io",
  "https://1rpc.io/bnb",
];

export function getBscRpcUrls(preferLogCapable = false): string[] {
  const env = getEnv();
  const envCandidates = [
    env.BSC_RPC_URL,
    env.BSC_RPC_FALLBACK_URL,
    ...(env.BSC_RPC_FALLBACK_URLS || "").split(","),
  ]
    .map((u) => (u || "").trim())
    .filter((u) => /^https?:\/\//i.test(u) && !/rpc\.ankr\.com\/bsc\/?$/i.test(u));

  const ordered = preferLogCapable
    ? [
        ...LOG_CAPABLE_BSC_RPCS.slice(0, 1),
        ...envCandidates,
        ...LOG_CAPABLE_BSC_RPCS.slice(1),
      ]
    : [...envCandidates, ...LOG_CAPABLE_BSC_RPCS];

  return Array.from(new Set(ordered));
}

export function getUsdtContractAddress(): string {
  const env = getEnv();
  const configured = env.USDT_BEP20_CONTRACT?.trim();
  if (configured && ethers.isAddress(configured)) {
    return ethers.getAddress(configured);
  }
  return OFFICIAL_BSC_USDT_CONTRACT;
}

export function getMasterSweepWalletAddress(): string | null {
  const env = getEnv();
  const raw =
    env.MASTER_SWEEP_WALLET_ADDRESS?.trim() ||
    env.TREASURY_DEPOSIT_ADDRESS_BEP20?.trim() ||
    "";
  if (!raw || !ethers.isAddress(raw)) return null;
  return ethers.getAddress(raw);
}

export function getBscScanTxUrl(txHash: string): string {
  return `https://bscscan.com/tx/${encodeURIComponent(txHash)}`;
}

export function getBscScanAddressUrl(address: string): string {
  return `https://bscscan.com/address/${encodeURIComponent(address)}`;
}

/**
 * Executes an RPC task across configured BSC Mainnet providers with automatic failover.
 */
export async function withBscProvider<T>(
  task: (provider: ethers.JsonRpcProvider, rpcUrl: string) => Promise<T>,
  opts?: { timeoutMs?: number; preferLogCapable?: boolean }
): Promise<T> {
  const urls = getBscRpcUrls(Boolean(opts?.preferLogCapable));
  const timeoutMs = opts?.timeoutMs ?? 15_000;
  const errors: string[] = [];

  for (const rpcUrl of urls) {
    const provider = new ethers.JsonRpcProvider(
      rpcUrl,
      { name: "bnb", chainId: BSC_MAINNET_CHAIN_ID },
      { staticNetwork: true }
    );
    try {
      const result = await Promise.race([
        task(provider, rpcUrl),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`RPC timeout (${rpcUrl})`)), timeoutMs)
        ),
      ]);
      return result;
    } catch (err) {
      errors.push(`${rpcUrl}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      provider.destroy();
    }
  }

  throw new Error(`All BSC RPC providers failed: ${errors.join(" | ")}`);
}

export interface BscScanTokenTransfer {
  txHash: string;
  from: string;
  to: string;
  valueRaw: string;
  blockNumber: number;
  confirmations: number;
  timestampSec: number;
}

/**
 * Optional BscScan API fallback for querying incoming BEP-20 USDT transfers to a specific address.
 */
export async function fetchBscScanIncomingUsdt(
  depositAddress: string
): Promise<BscScanTokenTransfer[]> {
  const env = getEnv();
  const apiKey = env.BSCSCAN_API_KEY?.trim();
  const contract = getUsdtContractAddress();
  const params = new URLSearchParams({
    chainid: String(BSC_MAINNET_CHAIN_ID),
    module: "account",
    action: "tokentx",
    contractaddress: contract,
    address: depositAddress,
    page: "1",
    offset: "10",
    sort: "desc",
    ...(apiKey ? { apikey: apiKey } : {}),
  });

  try {
    const res = await fetch(`https://api.etherscan.io/v2/api?${params.toString()}`, {
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return [];
    const payload = (await res.json()) as {
      status?: string;
      result?: Array<{
        hash: string;
        from: string;
        to: string;
        value: string;
        blockNumber: string;
        confirmations: string;
        timeStamp: string;
      }>;
    };
    if (payload.status !== "1" || !Array.isArray(payload.result)) return [];

    const lowerTarget = depositAddress.toLowerCase();
    return payload.result
      .filter((tx) => tx.to?.toLowerCase() === lowerTarget)
      .map((tx) => ({
        txHash: tx.hash,
        from: ethers.getAddress(tx.from),
        to: ethers.getAddress(tx.to),
        valueRaw: tx.value,
        blockNumber: Number(tx.blockNumber),
        confirmations: Number(tx.confirmations || 0),
        timestampSec: Number(tx.timeStamp || 0),
      }));
  } catch {
    return [];
  }
}
