import { ethers } from "ethers";
import {
  BSC_USDT_DECIMALS,
  ERC20_TRANSFER_TOPIC,
  ERC20_USDT_ABI,
  fetchBscScanIncomingUsdt,
  getBscScanAddressUrl,
  getUsdtContractAddress,
  withBscProvider,
} from "@/lib/bep20-gateway/config";

const BURN_OR_SYSTEM_ADDRESSES = new Set([
  "0x0000000000000000000000000000000000000000",
  "0x000000000000000000000000000000000000dead",
  "0x0000000000000000000000000000000000000001",
  "0x0000000000000000000000000000000000000002",
  "0x0000000000000000000000000000000000000003",
]);

const ERC20_PROBE_ABI = [
  "function symbol() view returns (string)",
  "function totalSupply() view returns (uint256)",
  "function decimals() view returns (uint8)",
] as const;

export type BscScanVerificationTier =
  | "usdt_bep20_verified"
  | "bsc_active_wallet"
  | "unverified";

export interface BscScanAddressVerificationResult {
  valid: boolean;
  normalizedAddress: string | null;
  network: "BEP20";
  tier: BscScanVerificationTier;
  isContract: boolean;
  isTokenContract: boolean;
  tokenSymbol: string | null;
  usdtBalance: string;
  bnbBalance: string;
  txCount: number;
  hasUsdtHistory: boolean;
  bscScanUrl: string | null;
  code:
    | "VERIFIED_USDT_BEP20"
    | "VERIFIED_BSC_ACTIVE"
    | "INVALID_FORMAT"
    | "UNSUPPORTED_NETWORK"
    | "BURN_ADDRESS"
    | "TOKEN_CONTRACT_ADDRESS"
    | "NO_BSC_ACTIVITY"
    | "BSC_VERIFICATION_UNAVAILABLE";
  reason: string;
  checkedAt: string;
}

/**
 * Verifies live against BNB Smart Chain (Chain 56) & BscScan whether an address is a genuine
 * USDT (BEP-20) recipient wallet. Blocks:
 *  - Non-BEP20 formats (TRC-20 T..., BTC, Solana, malformed hex)
 *  - Zero / burn addresses
 *  - The USDT BEP-20 contract itself or any ERC-20/BEP-20 token contract
 *  - Addresses with zero USDT BEP-20 balance/history AND zero BNB/BSC transactions on BscScan
 */
export async function verifyBep20UsdtBeneficiaryAddress(
  rawAddress: string
): Promise<BscScanAddressVerificationResult> {
  const checkedAt = new Date().toISOString();
  const trimmed = (rawAddress ?? "").trim();

  if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(trimmed)) {
    return {
      valid: false,
      normalizedAddress: null,
      network: "BEP20",
      tier: "unverified",
      isContract: false,
      isTokenContract: false,
      tokenSymbol: null,
      usdtBalance: "0",
      bnbBalance: "0",
      txCount: 0,
      hasUsdtHistory: false,
      bscScanUrl: null,
      code: "UNSUPPORTED_NETWORK",
      reason:
        "This is a TRON (TRC-20) address. Only BNB Smart Chain USDT (BEP-20, 0x...) addresses are allowed.",
      checkedAt,
    };
  }

  if (!/^0x[0-9a-fA-F]{40}$/.test(trimmed) || !ethers.isAddress(trimmed)) {
    return {
      valid: false,
      normalizedAddress: null,
      network: "BEP20",
      tier: "unverified",
      isContract: false,
      isTokenContract: false,
      tokenSymbol: null,
      usdtBalance: "0",
      bnbBalance: "0",
      txCount: 0,
      hasUsdtHistory: false,
      bscScanUrl: null,
      code: "INVALID_FORMAT",
      reason:
        "Invalid BEP-20 address format. Enter a valid 42-character BNB Smart Chain address starting with 0x.",
      checkedAt,
    };
  }

  const normalized = ethers.getAddress(trimmed);
  const lower = normalized.toLowerCase();
  const bscScanUrl = getBscScanAddressUrl(normalized);
  const usdtContract = getUsdtContractAddress();

  if (BURN_OR_SYSTEM_ADDRESSES.has(lower)) {
    return {
      valid: false,
      normalizedAddress: normalized,
      network: "BEP20",
      tier: "unverified",
      isContract: false,
      isTokenContract: false,
      tokenSymbol: null,
      usdtBalance: "0",
      bnbBalance: "0",
      txCount: 0,
      hasUsdtHistory: false,
      bscScanUrl,
      code: "BURN_ADDRESS",
      reason: "Zero or burn addresses cannot be used as a USDT (BEP-20) withdrawal beneficiary.",
      checkedAt,
    };
  }

  if (lower === usdtContract.toLowerCase()) {
    return {
      valid: false,
      normalizedAddress: normalized,
      network: "BEP20",
      tier: "unverified",
      isContract: true,
      isTokenContract: true,
      tokenSymbol: "USDT",
      usdtBalance: "0",
      bnbBalance: "0",
      txCount: 0,
      hasUsdtHistory: false,
      bscScanUrl,
      code: "TOKEN_CONTRACT_ADDRESS",
      reason:
        "This is the official USDT (BEP-20) token smart contract address — NOT your personal wallet. Sending funds here will permanently lose them.",
      checkedAt,
    };
  }

  try {
    const onChain = await withBscProvider(
      async (provider) => {
        const usdt = new ethers.Contract(usdtContract, ERC20_USDT_ABI, provider);
        const balanceOfFn = usdt.getFunction("balanceOf");

        const [code, bnbWei, txCount, usdtWei] = await Promise.all([
          provider.getCode(normalized),
          provider.getBalance(normalized),
          provider.getTransactionCount(normalized),
          balanceOfFn(normalized) as Promise<bigint>,
        ]);

        const isContract = Boolean(code && code !== "0x");
        let isTokenContract = false;
        let tokenSymbol: string | null = null;

        if (isContract) {
          // Reject BEP-20 token contracts (sending USDT to a token contract burns funds)
          try {
            const probe = new ethers.Contract(normalized, ERC20_PROBE_ABI, provider);
            const [sym, supply] = await Promise.all([
              probe.getFunction("symbol")(),
              probe.getFunction("totalSupply")(),
            ]);
            if (typeof sym === "string" && sym.length > 0 && BigInt(supply) >= BigInt(0)) {
              isTokenContract = true;
              tokenSymbol = sym;
            }
          } catch {
            // Non-token smart contract wallet (e.g. exchange forwarder / Safe multisig)
          }
        }

        let hasUsdtHistory = usdtWei > BigInt(0);

        // If 0 USDT balance right now, check BscScan API & recent BSC USDT logs for prior USDT BEP-20 transfers
        if (!hasUsdtHistory && !isTokenContract) {
          const bscScanTxs = await fetchBscScanIncomingUsdt(normalized);
          if (bscScanTxs.length > 0) {
            hasUsdtHistory = true;
          } else {
            try {
              const latestBlock = await provider.getBlockNumber();
              const fromBlock = Math.max(0, latestBlock - 4_500);
              const padded = ethers.zeroPadValue(lower, 32);
              const [inLogs, outLogs] = await Promise.all([
                provider
                  .getLogs({
                    address: usdtContract,
                    fromBlock,
                    toBlock: latestBlock,
                    topics: [ERC20_TRANSFER_TOPIC, null, [padded]],
                  })
                  .catch(() => []),
                provider
                  .getLogs({
                    address: usdtContract,
                    fromBlock,
                    toBlock: latestBlock,
                    topics: [ERC20_TRANSFER_TOPIC, [padded], null],
                  })
                  .catch(() => []),
              ]);
              if (inLogs.length > 0 || outLogs.length > 0) {
                hasUsdtHistory = true;
              }
            } catch {
              // ignore log window limitation
            }
          }
        }

        return {
          isContract,
          isTokenContract,
          tokenSymbol,
          bnbWei,
          txCount,
          usdtWei,
          hasUsdtHistory,
        };
      },
      { timeoutMs: 15_000, preferLogCapable: true }
    );

    const usdtBalance = ethers.formatUnits(onChain.usdtWei, BSC_USDT_DECIMALS);
    const bnbBalance = ethers.formatEther(onChain.bnbWei);

    if (onChain.isTokenContract) {
      return {
        valid: false,
        normalizedAddress: normalized,
        network: "BEP20",
        tier: "unverified",
        isContract: true,
        isTokenContract: true,
        tokenSymbol: onChain.tokenSymbol,
        usdtBalance,
        bnbBalance,
        txCount: onChain.txCount,
        hasUsdtHistory: onChain.hasUsdtHistory,
        bscScanUrl,
        code: "TOKEN_CONTRACT_ADDRESS",
        reason: `Address is a BEP-20 token contract (${onChain.tokenSymbol ?? "ERC-20"}) on BscScan, not a personal USDT wallet. Withdrawals to token contracts are blocked.`,
        checkedAt,
      };
    }

    if (onChain.usdtWei > BigInt(0) || onChain.hasUsdtHistory) {
      return {
        valid: true,
        normalizedAddress: normalized,
        network: "BEP20",
        tier: "usdt_bep20_verified",
        isContract: onChain.isContract,
        isTokenContract: false,
        tokenSymbol: null,
        usdtBalance,
        bnbBalance,
        txCount: onChain.txCount,
        hasUsdtHistory: true,
        bscScanUrl,
        code: "VERIFIED_USDT_BEP20",
        reason: "Verified USDT (BEP-20) address on BNB Smart Chain / BscScan.",
        checkedAt,
      };
    }

    if (onChain.bnbWei > BigInt(0) || onChain.txCount > 0) {
      return {
        valid: true,
        normalizedAddress: normalized,
        network: "BEP20",
        tier: "bsc_active_wallet",
        isContract: onChain.isContract,
        isTokenContract: false,
        tokenSymbol: null,
        usdtBalance,
        bnbBalance,
        txCount: onChain.txCount,
        hasUsdtHistory: false,
        bscScanUrl,
        code: "VERIFIED_BSC_ACTIVE",
        reason:
          "Verified active BNB Smart Chain (BEP-20) wallet on BscScan (eligible to receive USDT BEP-20).",
        checkedAt,
      };
    }

    return {
      valid: false,
      normalizedAddress: normalized,
      network: "BEP20",
      tier: "unverified",
      isContract: onChain.isContract,
      isTokenContract: false,
      tokenSymbol: null,
      usdtBalance: "0",
      bnbBalance: "0",
      txCount: 0,
      hasUsdtHistory: false,
      bscScanUrl,
      code: "NO_BSC_ACTIVITY",
      reason:
        "This address shows no verified USDT (BEP-20) balance, USDT transfers, BNB balance, or BSC activity on BscScan. Please enter an active USDT BEP-20 wallet address.",
      checkedAt,
    };
  } catch (err) {
    return {
      valid: false,
      normalizedAddress: normalized,
      network: "BEP20",
      tier: "unverified",
      isContract: false,
      isTokenContract: false,
      tokenSymbol: null,
      usdtBalance: "0",
      bnbBalance: "0",
      txCount: 0,
      hasUsdtHistory: false,
      bscScanUrl,
      code: "BSC_VERIFICATION_UNAVAILABLE",
      reason: `Unable to verify address on BNB Smart Chain / BscScan right now (${err instanceof Error ? err.message : "network timeout"}). Please try again.`,
      checkedAt,
    };
  }
}
