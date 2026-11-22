import { ethers } from "ethers";
import { withSystemContext } from "@/lib/db/pool";
import { getEnv } from "@/lib/env";
import { recordAuditLog } from "@/lib/audit/logger";
import {
  BSC_USDT_DECIMALS,
  ERC20_USDT_ABI,
  getBscScanTxUrl,
  getMasterSweepWalletAddress,
  getUsdtContractAddress,
  withBscProvider,
} from "@/lib/bep20-gateway/config";
import {
  deriveBep20SweepSigner,
  getHotGasWalletSigner,
} from "@/lib/bep20-gateway/hd-wallet";

export interface SweepExecutionResult {
  sessionId: string;
  sweepId: string;
  status: "SWEPT_TO_MASTER" | "GAS_FUNDED" | "PENDING" | "FAILED" | "SKIPPED";
  gasTxHash?: string | null;
  sweepTxHash?: string | null;
  amountUsdt?: string;
  error?: string;
}

/**
 * Instant Master-Wallet Auto-Sweep Worker for a single paid deposit session:
 *  a) Checks on-chain USDT balance and BNB gas balance of the child deposit address.
 *  b) If BNB < required sweep gas (~0.0006 BNB), Hot Gas Wallet sends exact micro-BNB shortfall.
 *  c) Once gas is confirmed, derived HD child signer transfers 100% USDT to MASTER_SWEEP_WALLET_ADDRESS.
 *  d) Persists gas_tx_hash, sweep_tx_hash, and final SWEPT_TO_MASTER status atomically.
 */
export async function sweepSessionToMaster(
  sessionId: string
): Promise<SweepExecutionResult> {
  const env = getEnv();
  const masterWallet = getMasterSweepWalletAddress();

  // Claim & inspect sweep job
  const job = await withSystemContext(async (client) => {
    const res = await client.query<{
      sweep_id: string;
      session_id: string;
      address_index: string;
      deposit_address: string;
      master_wallet: string;
      status: string;
      gas_tx_hash: string | null;
      sweep_tx_hash: string | null;
      amount_usdt: string;
    }>(
      `SELECT
        sr.id AS sweep_id,
        sr.session_id,
        ds.address_index::text,
        sr.deposit_address,
        sr.master_wallet,
        sr.status,
        sr.gas_tx_hash,
        sr.sweep_tx_hash,
        sr.amount_usdt::text
       FROM public.sweep_records sr
       JOIN public.deposit_sessions ds ON ds.id = sr.session_id
       WHERE sr.session_id = $1
       FOR UPDATE OF sr SKIP LOCKED`,
      [sessionId]
    );
    return res.rows[0] ?? null;
  });

  if (!job) {
    return {
      sessionId,
      sweepId: "",
      status: "SKIPPED",
      error: "Sweep record not found or currently locked by another worker.",
    };
  }

  if (job.status === "SWEPT_TO_MASTER" && job.sweep_tx_hash) {
    return {
      sessionId,
      sweepId: job.sweep_id,
      status: "SWEPT_TO_MASTER",
      gasTxHash: job.gas_tx_hash,
      sweepTxHash: job.sweep_tx_hash,
      amountUsdt: job.amount_usdt,
    };
  }

  if (!env.BEP20_AUTO_SWEEP_ENABLED) {
    return {
      sessionId,
      sweepId: job.sweep_id,
      status: "SKIPPED",
      error: "BEP20_AUTO_SWEEP_ENABLED is disabled.",
    };
  }

  const targetMaster = masterWallet || (ethers.isAddress(job.master_wallet) ? ethers.getAddress(job.master_wallet) : null);
  if (!targetMaster) {
    await markSweepFailed(job.sweep_id, "MASTER_SWEEP_WALLET_ADDRESS is not configured.");
    return {
      sessionId,
      sweepId: job.sweep_id,
      status: "FAILED",
      error: "MASTER_SWEEP_WALLET_ADDRESS is not configured.",
    };
  }

  if (!env.HD_WALLET_MNEMONIC?.trim() || !env.HOT_GAS_WALLET_PRIVATE_KEY?.trim()) {
    const msg = "Auto-sweep keys (HD_WALLET_MNEMONIC / HOT_GAS_WALLET_PRIVATE_KEY) not configured yet.";
    await markSweepFailed(job.sweep_id, msg);
    return { sessionId, sweepId: job.sweep_id, status: "FAILED", error: msg };
  }

  let gasTxHash: string | null = job.gas_tx_hash;
  let gasBnbSentStr: string | null = null;

  try {
    const result = await withBscProvider(
      async (provider) => {
        const usdtAddress = getUsdtContractAddress();
        const childSigner = deriveBep20SweepSigner(Number(job.address_index), provider);

        if (childSigner.address.toLowerCase() !== job.deposit_address.toLowerCase()) {
          throw new Error(
            `Derived child address mismatch for index ${job.address_index}: expected ${job.deposit_address}, got ${childSigner.address}`
          );
        }

        const usdtRead = new ethers.Contract(usdtAddress, ERC20_USDT_ABI, provider);
        const balanceOfFn = usdtRead.getFunction("balanceOf");
        const fullBalanceWei: bigint = await balanceOfFn(childSigner.address);
        if (fullBalanceWei <= BigInt(0)) {
          throw new Error("Deposit address currently has 0 on-chain USDT balance to sweep.");
        }

        const formattedUsdt = ethers.formatUnits(fullBalanceWei, BSC_USDT_DECIMALS);

        // Step a & b: Calculate required sweep gas dynamically with safe floor & hot-wallet awareness
        const feeData = await provider.getFeeData();
        const rawGasPrice = feeData.gasPrice ?? ethers.parseUnits("1", "gwei");
        const minBscGasPrice = ethers.parseUnits("0.1", "gwei");
        const baseGasPrice = rawGasPrice > minBscGasPrice ? rawGasPrice : minBscGasPrice;
        const gasPrice = (baseGasPrice * BigInt(125)) / BigInt(100);
        const estimatedGasLimit = BigInt(75_000);
        const dynamicGasCost = (estimatedGasLimit * gasPrice * BigInt(150)) / BigInt(100);
        const minSafeGasWei = ethers.parseEther("0.00012");
        const minimumRequiredBnb =
          dynamicGasCost > minSafeGasWei ? dynamicGasCost : minSafeGasWei;
        const configuredTargetWei = ethers.parseEther(
          env.BEP20_SWEEP_MIN_BNB_THRESHOLD || "0.0006"
        );
        const gasTransferFee = (BigInt(21_000) * gasPrice * BigInt(150)) / BigInt(100);

        const currentBnbWei = await provider.getBalance(childSigner.address);
        if (currentBnbWei < minimumRequiredBnb) {
          const hotGasWallet = getHotGasWalletSigner(provider);
          const hotBalance = await provider.getBalance(hotGasWallet.address);

          // Prefer configured target (0.0006 BNB) when hot wallet comfortably covers it;
          // otherwise fund exact dynamic gas + safety headroom so small BNB balances still sweep cleanly.
          const desiredChildBnb =
            configuredTargetWei > minimumRequiredBnb &&
            hotBalance >= configuredTargetWei - currentBnbWei + gasTransferFee * BigInt(2)
              ? configuredTargetWei
              : minimumRequiredBnb;

          const topUpWei = desiredChildBnb - currentBnbWei;
          if (hotBalance < topUpWei + gasTransferFee) {
            throw new Error(
              `Insufficient BNB in hot gas wallet ${hotGasWallet.address} (${ethers.formatEther(hotBalance)} BNB available, need ${ethers.formatEther(topUpWei + gasTransferFee)} BNB).`
            );
          }

          const gasTx = await hotGasWallet.sendTransaction({
            to: childSigner.address,
            value: topUpWei,
            gasLimit: BigInt(21_000),
            gasPrice,
          });
          gasTxHash = gasTx.hash;
          gasBnbSentStr = ethers.formatEther(topUpWei);

          const gasReceipt = await gasTx.wait(1);
          if (!gasReceipt || gasReceipt.status !== 1) {
            throw new Error(`Gas funding transaction reverted (${gasTx.hash}).`);
          }

          // Wait briefly for load-balanced RPC nodes to reflect the updated BNB balance
          for (let waitTry = 0; waitTry < 6; waitTry++) {
            const refreshedBnb = await provider.getBalance(childSigner.address);
            if (refreshedBnb >= minimumRequiredBnb) break;
            await new Promise((resolve) => setTimeout(resolve, 1000));
          }

          await withSystemContext(async (client) => {
            await client.query(
              `UPDATE public.sweep_records
               SET status = 'GAS_FUNDED',
                   gas_tx_hash = $2,
                   gas_bnb_sent = $3,
                   master_wallet = $4,
                   error_log = NULL,
                   updated_at = NOW()
               WHERE id = $1`,
              [job.sweep_id, gasTxHash, gasBnbSentStr, targetMaster]
            );
          });
        }

        // Step c: Execute ERC-20 transfer(MASTER_SWEEP_WALLET_ADDRESS, full_balance)
        const usdtWrite = new ethers.Contract(usdtAddress, ERC20_USDT_ABI, childSigner);
        const transferFn = usdtWrite.getFunction("transfer");
        const sweepTx: ethers.ContractTransactionResponse = await transferFn(
          targetMaster,
          fullBalanceWei,
          {
            gasLimit: estimatedGasLimit,
            gasPrice,
          }
        );
        const sweepReceipt = await sweepTx.wait(1);
        if (!sweepReceipt || sweepReceipt.status !== 1) {
          throw new Error(`USDT sweep transaction reverted (${sweepTx.hash}).`);
        }

        return {
          gasTxHash,
          gasBnbSentStr,
          sweepTxHash: sweepTx.hash as string,
          amountUsdt: formattedUsdt,
        };
      },
      { timeoutMs: 45_000 }
    );

    // Step d: Persist completed sweep record & audit log
    await withSystemContext(async (client) => {
      await client.query(
        `UPDATE public.sweep_records
         SET status = 'SWEPT_TO_MASTER',
             master_wallet = $2,
             gas_tx_hash = COALESCE($3, gas_tx_hash),
             gas_bnb_sent = COALESCE($4, gas_bnb_sent),
             sweep_tx_hash = $5,
             amount_usdt = $6,
             error_log = NULL,
             swept_at = NOW(),
             updated_at = NOW()
         WHERE id = $1`,
        [
          job.sweep_id,
          targetMaster,
          result.gasTxHash,
          result.gasBnbSentStr,
          result.sweepTxHash,
          result.amountUsdt,
        ]
      );

      await recordAuditLog(client, {
        actorRole: "system",
        eventType: "bep20_gateway.swept_to_master",
        resourceType: "sweep_record",
        resourceId: job.sweep_id,
        details: {
          sessionId,
          depositAddress: job.deposit_address,
          masterWallet: targetMaster,
          amountUsdt: result.amountUsdt,
          gasTxHash: result.gasTxHash,
          sweepTxHash: result.sweepTxHash,
        },
      });
    });

    return {
      sessionId,
      sweepId: job.sweep_id,
      status: "SWEPT_TO_MASTER",
      gasTxHash: result.gasTxHash,
      sweepTxHash: result.sweepTxHash,
      amountUsdt: result.amountUsdt,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const message = rawMsg
      .replace(/value="[^"]*"/g, 'value="[REDACTED]"')
      .replace(/0x[0-9a-fA-F]{64}/g, "[REDACTED_KEY]")
      .slice(0, 600);
    await markSweepFailed(job.sweep_id, message, gasTxHash, gasBnbSentStr);
    return {
      sessionId,
      sweepId: job.sweep_id,
      status: "FAILED",
      gasTxHash,
      error: message,
    };
  }
}

async function markSweepFailed(
  sweepId: string,
  errorMessage: string,
  gasTxHash?: string | null,
  gasBnbSent?: string | null
) {
  await withSystemContext(async (client) => {
    await client.query(
      `UPDATE public.sweep_records
       SET status = 'FAILED',
           retry_count = retry_count + 1,
           gas_tx_hash = COALESCE($3, gas_tx_hash),
           gas_bnb_sent = COALESCE($4, gas_bnb_sent),
           error_log = $2,
           updated_at = NOW()
       WHERE id = $1`,
      [sweepId, errorMessage.slice(0, 1000), gasTxHash ?? null, gasBnbSent ?? null]
    );
  });
}

export async function processPendingSweeps(limit = 10): Promise<SweepExecutionResult[]> {
  const pendingIds = await withSystemContext(async (client) => {
    const res = await client.query<{ session_id: string }>(
      `SELECT session_id
       FROM public.sweep_records
       WHERE status IN ('PENDING', 'GAS_FUNDED', 'FAILED')
         AND retry_count < 8
       ORDER BY created_at ASC
       LIMIT $1`,
      [limit]
    );
    return res.rows.map((r) => r.session_id);
  });

  const results: SweepExecutionResult[] = [];
  for (const sessionId of pendingIds) {
    results.push(await sweepSessionToMaster(sessionId));
  }
  return results;
}

export interface BnbReclaimResult {
  sessionId: string;
  depositAddress: string;
  masterWallet: string;
  status: "RECLAIMED" | "NO_RECLAIMABLE_BNB" | "FAILED";
  bnbBalanceBefore: string;
  amountReclaimedBnb?: string;
  txHash?: string;
  explorerTxUrl?: string;
  error?: string;
}

/**
 * Reclaims 100% of leftover/deposited native BNB from a unique BIP-44 deposit address
 * (`balance - exact 21,000 gas fee`) directly to `MASTER_SWEEP_WALLET_ADDRESS`.
 */
export async function reclaimBnbToMaster(
  sessionId: string,
  adminUserId?: string
): Promise<BnbReclaimResult> {
  const targetMaster = getMasterSweepWalletAddress();
  if (!targetMaster) {
    return {
      sessionId,
      depositAddress: "",
      masterWallet: "",
      status: "FAILED",
      bnbBalanceBefore: "0",
      error: "MASTER_SWEEP_WALLET_ADDRESS is not configured.",
    };
  }

  const sess = await withSystemContext(async (client) => {
    const res = await client.query<{
      id: string;
      address_index: string;
      deposit_address: string;
    }>(
      `SELECT id, address_index::text, deposit_address
       FROM public.deposit_sessions
       WHERE id = $1`,
      [sessionId]
    );
    return res.rows[0] ?? null;
  });

  if (!sess) {
    return {
      sessionId,
      depositAddress: "",
      masterWallet: targetMaster,
      status: "FAILED",
      bnbBalanceBefore: "0",
      error: "Deposit session not found.",
    };
  }

  try {
    const outcome = await withBscProvider(
      async (provider) => {
        const childSigner = deriveBep20SweepSigner(Number(sess.address_index), provider);
        if (childSigner.address.toLowerCase() !== sess.deposit_address.toLowerCase()) {
          throw new Error(
            `Derived child address mismatch for index ${sess.address_index}.`
          );
        }

        const balanceWei = await provider.getBalance(childSigner.address);
        const balanceBnb = ethers.formatEther(balanceWei);

        const feeData = await provider.getFeeData();
        const rawGasPrice = feeData.gasPrice ?? ethers.parseUnits("1", "gwei");
        const minBscGasPrice = ethers.parseUnits("0.1", "gwei");
        const baseGasPrice = rawGasPrice > minBscGasPrice ? rawGasPrice : minBscGasPrice;
        const gasPrice = (baseGasPrice * BigInt(115)) / BigInt(100);
        const gasLimit = BigInt(21_000);
        const gasFeeWei = gasLimit * gasPrice;

        if (balanceWei <= gasFeeWei) {
          return {
            status: "NO_RECLAIMABLE_BNB" as const,
            bnbBalanceBefore: balanceBnb,
            error: `Address holds ${balanceBnb} BNB, which is not enough to cover the ~${ethers.formatEther(gasFeeWei)} BNB transfer gas fee.`,
          };
        }

        const sendValueWei = balanceWei - gasFeeWei;
        const tx = await childSigner.sendTransaction({
          to: targetMaster,
          value: sendValueWei,
          gasLimit,
          gasPrice,
        });

        const receipt = await tx.wait(1);
        if (!receipt || receipt.status !== 1) {
          throw new Error(`BNB reclaim transaction reverted (${tx.hash}).`);
        }

        return {
          status: "RECLAIMED" as const,
          bnbBalanceBefore: balanceBnb,
          amountReclaimedBnb: ethers.formatEther(sendValueWei),
          txHash: tx.hash,
          explorerTxUrl: getBscScanTxUrl(tx.hash),
        };
      },
      { timeoutMs: 45_000 }
    );

    if (outcome.status === "RECLAIMED") {
      await withSystemContext(async (client) => {
        await client.query(
          `UPDATE public.deposit_sessions
           SET bnb_reclaim_tx_hash = $2,
               bnb_reclaimed_amount = COALESCE(bnb_reclaimed_amount, 0) + $3::numeric,
               bnb_reclaimed_at = NOW(),
               updated_at = NOW()
           WHERE id = $1`,
          [sess.id, outcome.txHash, outcome.amountReclaimedBnb]
        );

        await recordAuditLog(client, {
          actorUserId: adminUserId ?? null,
          actorRole: adminUserId ? "super_admin" : "system",
          eventType: "bep20_gateway.bnb_reclaimed_to_master",
          resourceType: "deposit_session",
          resourceId: sess.id,
          details: {
            depositAddress: sess.deposit_address,
            masterWallet: targetMaster,
            bnbBalanceBefore: outcome.bnbBalanceBefore,
            amountReclaimedBnb: outcome.amountReclaimedBnb,
            txHash: outcome.txHash,
          },
        });
      });
    }

    return {
      sessionId: sess.id,
      depositAddress: sess.deposit_address,
      masterWallet: targetMaster,
      ...outcome,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const message = rawMsg
      .replace(/value="[^"]*"/g, 'value="[REDACTED]"')
      .replace(/0x[0-9a-fA-F]{64}/g, "[REDACTED_KEY]")
      .slice(0, 500);
    return {
      sessionId: sess.id,
      depositAddress: sess.deposit_address,
      masterWallet: targetMaster,
      status: "FAILED",
      bnbBalanceBefore: "0",
      error: message,
    };
  }
}

export interface UniqueAddressesBnbSummary {
  totalBnbBalance: string;
  addressesWithBnbCount: number;
  reclaimableAddressesCount: number;
  totalScannedAddresses: number;
  estimatedGasFeeBnb: string;
  balancesBySession: Record<string, string>;
}

/**
 * Fetches live on-chain native BNB balances across all unique BIP-44 deposit addresses.
 */
export async function getUniqueAddressesBnbSummary(
  limit = 200
): Promise<UniqueAddressesBnbSummary> {
  const rows = await withSystemContext(async (client) => {
    const res = await client.query<{
      id: string;
      deposit_address: string;
      has_pending_usdt_sweep: boolean;
    }>(
      `SELECT
        ds.id,
        ds.deposit_address,
        EXISTS (
          SELECT 1 FROM public.sweep_records sr
          WHERE sr.session_id = ds.id AND sr.status IN ('PENDING', 'GAS_FUNDED')
        ) AS has_pending_usdt_sweep
       FROM public.deposit_sessions ds
       ORDER BY ds.created_at DESC
       LIMIT $1`,
      [limit]
    );
    return res.rows;
  });

  if (rows.length === 0) {
    return {
      totalBnbBalance: "0",
      addressesWithBnbCount: 0,
      reclaimableAddressesCount: 0,
      totalScannedAddresses: 0,
      estimatedGasFeeBnb: "0.0000024",
      balancesBySession: {},
    };
  }

  return withBscProvider(
    async (provider) => {
      const feeData = await provider.getFeeData();
      const rawGasPrice = feeData.gasPrice ?? ethers.parseUnits("1", "gwei");
      const minBscGasPrice = ethers.parseUnits("0.1", "gwei");
      const baseGasPrice = rawGasPrice > minBscGasPrice ? rawGasPrice : minBscGasPrice;
      const gasPrice = (baseGasPrice * BigInt(115)) / BigInt(100);
      const gasFeeWei = BigInt(21_000) * gasPrice;

      let totalWei = BigInt(0);
      let addressesWithBnbCount = 0;
      let reclaimableAddressesCount = 0;
      const balancesBySession: Record<string, string> = {};

      const batchSize = 15;
      for (let i = 0; i < rows.length; i += batchSize) {
        const chunk = rows.slice(i, i + batchSize);
        const results = await Promise.all(
          chunk.map(async (r) => {
            try {
              const bal = await provider.getBalance(r.deposit_address);
              return { r, bal };
            } catch {
              return { r, bal: BigInt(0) };
            }
          })
        );
        for (const { r, bal } of results) {
          balancesBySession[r.id] = ethers.formatEther(bal);
          if (bal > BigInt(0)) {
            totalWei += bal;
            addressesWithBnbCount += 1;
            if (bal > gasFeeWei && !r.has_pending_usdt_sweep) {
              reclaimableAddressesCount += 1;
            }
          }
        }
      }

      return {
        totalBnbBalance: ethers.formatEther(totalWei),
        addressesWithBnbCount,
        reclaimableAddressesCount,
        totalScannedAddresses: rows.length,
        estimatedGasFeeBnb: ethers.formatEther(gasFeeWei),
        balancesBySession,
      };
    },
    { timeoutMs: 25_000 }
  );
}

export interface BulkBnbReclaimSummary {
  scannedAddresses: number;
  fundedAddresses: number;
  reclaimedCount: number;
  totalReclaimedBnb: string;
  skippedCount: number;
  errors: string[];
  results: BnbReclaimResult[];
}

/**
 * Automatically sweeps leftover native BNB from ALL funded unique BIP-44 deposit addresses
 * (skipping any address with an active/pending USDT sweep) directly to MASTER_SWEEP_WALLET_ADDRESS.
 * Invoked automatically daily via Vercel Cron (`/api/cron/reclaim-bnb`) or manually from Admin.
 */
export async function reclaimAllUniqueAddressesBnbToMaster(
  adminUserId?: string,
  limit = 200
): Promise<BulkBnbReclaimSummary> {
  const summary: BulkBnbReclaimSummary = {
    scannedAddresses: 0,
    fundedAddresses: 0,
    reclaimedCount: 0,
    totalReclaimedBnb: "0",
    skippedCount: 0,
    errors: [],
    results: [],
  };

  const bnbScan = await getUniqueAddressesBnbSummary(limit);
  summary.scannedAddresses = bnbScan.totalScannedAddresses;
  summary.fundedAddresses = bnbScan.addressesWithBnbCount;

  const minGasWei = ethers.parseEther(bnbScan.estimatedGasFeeBnb || "0.0000025");

  // Load which sessions currently have pending USDT sweeps so we never drain gas needed for USDT
  const busySessions = await withSystemContext(async (client) => {
    const res = await client.query<{ session_id: string }>(
      `SELECT session_id FROM public.sweep_records WHERE status IN ('PENDING', 'GAS_FUNDED')`
    );
    return new Set(res.rows.map((r) => r.session_id));
  });

  let totalReclaimedWei = BigInt(0);

  for (const [sessionId, bnbStr] of Object.entries(bnbScan.balancesBySession)) {
    const balWei = ethers.parseEther(bnbStr || "0");
    if (balWei <= minGasWei) continue;
    if (busySessions.has(sessionId)) {
      summary.skippedCount += 1;
      continue;
    }

    const res = await reclaimBnbToMaster(sessionId, adminUserId);
    summary.results.push(res);
    if (res.status === "RECLAIMED" && res.amountReclaimedBnb) {
      summary.reclaimedCount += 1;
      totalReclaimedWei += ethers.parseEther(res.amountReclaimedBnb);
    } else if (res.status === "FAILED" && res.error) {
      summary.errors.push(`${res.depositAddress || sessionId}: ${res.error}`);
    } else {
      summary.skippedCount += 1;
    }
  }

  summary.totalReclaimedBnb = ethers.formatEther(totalReclaimedWei);
  return summary;
}
