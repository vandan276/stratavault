import { getEnv } from "@/lib/env";
import { hmacSign } from "@/lib/auth/crypto";
import {
  createBep20Adapter,
  verifyBep20UsdtTransfer,
  type Bep20RpcAdapter,
  type OnChainTransferVerification,
} from "@/lib/blockchain/bep20";
import {
  createTrc20Adapter,
  verifyTrc20UsdtTransfer,
  type Trc20RpcAdapter,
} from "@/lib/blockchain/trc20";
import { AppError } from "@/lib/security/http";

export interface BlockchainAdaptersOverride {
  bep20?: Bep20RpcAdapter;
  trc20?: Trc20RpcAdapter;
}

export async function verifyOnChainUsdtDeposit(
  input: {
    network: "BEP20" | "TRC20";
    txHash: string;
    expectedToAddress: string;
    expectedContractAddress: string;
    decimals?: number;
    rpcUrl?: string;
    rpcFallbackUrl?: string;
    chainId?: number;
  },
  adapters?: BlockchainAdaptersOverride
): Promise<OnChainTransferVerification> {
  if (input.network === "BEP20") {
    const adapter =
      adapters?.bep20 ??
      createBep20Adapter({
        rpcUrl: input.rpcUrl,
        rpcFallbackUrl: input.rpcFallbackUrl,
        chainId: input.chainId,
      });
    return verifyBep20UsdtTransfer(
      input.txHash,
      input.expectedToAddress,
      input.expectedContractAddress,
      adapter,
      input.decimals ?? 18
    );
  }

  const adapter =
    adapters?.trc20 ??
    createTrc20Adapter({
      rpcUrl: input.rpcUrl,
      rpcFallbackUrl: input.rpcFallbackUrl,
    });
  return verifyTrc20UsdtTransfer(
    input.txHash,
    input.expectedToAddress,
    input.expectedContractAddress,
    adapter,
    input.decimals ?? 6
  );
}

export interface PayoutBroadcastRequest {
  withdrawalId: string;
  network: "BEP20" | "TRC20";
  destinationAddress: string;
  netAmountUsdt: string;
  tokenContract: string;
}

export interface PayoutBroadcastResult {
  dispatched: boolean;
  txHash?: string;
  providerReference?: string;
}

/**
 * Dispatches approved withdrawal settlements to an external HSM/KMS signer service
 * via signed webhook. Private keys are NEVER held inside application code or database.
 */
export async function dispatchExternalPayout(
  req: PayoutBroadcastRequest
): Promise<PayoutBroadcastResult> {
  const env = getEnv();
  if (env.PAYOUT_PROVIDER === "unconfigured" || !env.PAYOUT_WEBHOOK_URL) {
    throw new AppError(
      "Automated KMS payout provider is not configured (PAYOUT_PROVIDER=unconfigured). Configure PAYOUT_WEBHOOK_URL and PAYOUT_WEBHOOK_SECRET or settle via verified manual treasury tx hash.",
      503,
      "PAYOUT_PROVIDER_UNCONFIGURED"
    );
  }

  const payload = JSON.stringify(req);
  const signature = hmacSign(payload, env.PAYOUT_WEBHOOK_SECRET);

  const response = await fetch(env.PAYOUT_WEBHOOK_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-StrataVault-Signature": signature,
      "Idempotency-Key": req.withdrawalId,
    },
    body: payload,
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new AppError(
      `External payout provider error (${response.status}): ${errText}`,
      502,
      "PAYOUT_GATEWAY_ERROR"
    );
  }

  const data = (await response.json()) as {
    txHash?: string;
    providerReference?: string;
  };
  return {
    dispatched: true,
    txHash: data.txHash,
    providerReference: data.providerReference,
  };
}
