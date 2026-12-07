import type { PoolClient } from "pg";
import { ethers } from "ethers";
import { withSystemContext } from "@/lib/db/pool";
import { getEnv } from "@/lib/env";
import { d, gt, toDbNumeric } from "@/lib/math/decimal";
import {
  getSystemLedgerAccountId,
  getUserLedgerAccountId,
  lockAndAdjustWallet,
  postLedgerTransaction,
} from "@/lib/ledger/engine";
import { recordAuditLog } from "@/lib/audit/logger";
import { dispatchNotification } from "@/lib/notifications/service";
import { sendWithdrawalCompletedEmail } from "@/lib/notifications/email";
import { recordPaymentAuditLog } from "@/lib/gateway/processor";
import { ensureWithdrawalMigration0015 } from "@/lib/withdrawals/ensure-migration";
import { AppError } from "@/lib/security/http";
import {
  BSC_MAINNET_CHAIN_ID,
  BSC_REQUIRED_CONFIRMATIONS,
  BSC_USDT_DECIMALS,
  ERC20_TRANSFER_TOPIC,
  ERC20_USDT_ABI,
  getBscScanAddressUrl,
  getBscScanTxUrl,
  getMasterSweepWalletAddress,
  getUsdtContractAddress,
  withBscProvider,
} from "@/lib/bep20-gateway/config";
import {
  deriveBep20WithdrawalRelayAddress,
  deriveBep20WithdrawalRelaySigner,
  getHotGasWalletSigner,
  getMasterWalletSigner,
  inspectMasterWalletSignerConfig,
} from "@/lib/bep20-gateway/hd-wallet";

export type Bep20WithdrawalPayoutStatus =
  | "PENDING"
  | "MASTER_SENT"
  | "RELAY_GAS_FUNDED"
  | "USER_BROADCASTED"
  | "CONFIRMING"
  | "COMPLETED"
  | "FAILED";

export interface Bep20WithdrawalPayoutView {
  id: string;
  withdrawalId: string;
  userId: string;
  destinationAddress: string;
  amountUsdt: string;
  relayAddressIndex: number;
  relayDerivationPath: string;
  relayAddress: string;
  relayExplorerUrl: string;
  masterWallet: string;
  masterExplorerUrl: string | null;
  masterTxHash: string | null;
  masterTxExplorerUrl: string | null;
  gasTxHash: string | null;
  gasTxExplorerUrl: string | null;
  gasBnbSent: string | null;
  userTxHash: string | null;
  userTxExplorerUrl: string | null;
  blockNumber: number | null;
  confirmations: number;
  requiredConfirmations: number;
  status: Bep20WithdrawalPayoutStatus;
  withdrawalStatus: string;
  retryCount: number;
  errorLog: string | null;
  lastCheckedAt: string | null;
  bscscanVerifiedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface RawPayoutRow {
  id: string;
  withdrawal_id: string;
  user_id: string;
  destination_address: string;
  amount_usdt: string;
  relay_address_index: string;
  relay_derivation_path: string;
  relay_address: string;
  master_wallet: string;
  master_tx_hash: string | null;
  gas_tx_hash: string | null;
  gas_bnb_sent: string | null;
  user_tx_hash: string | null;
  block_number: string | null;
  confirmations: number;
  required_confirmations: number;
  status: Bep20WithdrawalPayoutStatus;
  withdrawal_status?: string;
  reviewed_by?: string | null;
  approved_by?: string | null;
  retry_count: number;
  error_log: string | null;
  last_checked_at: string | null;
  bscscan_verified_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapPayoutRow(r: RawPayoutRow): Bep20WithdrawalPayoutView {
  const validMaster = ethers.isAddress(r.master_wallet);
  return {
    id: r.id,
    withdrawalId: r.withdrawal_id,
    userId: r.user_id,
    destinationAddress: r.destination_address,
    amountUsdt: r.amount_usdt,
    relayAddressIndex: Number(r.relay_address_index),
    relayDerivationPath: r.relay_derivation_path,
    relayAddress: r.relay_address,
    relayExplorerUrl: getBscScanAddressUrl(r.relay_address),
    masterWallet: r.master_wallet,
    masterExplorerUrl: validMaster ? getBscScanAddressUrl(r.master_wallet) : null,
    masterTxHash: r.master_tx_hash,
    masterTxExplorerUrl: r.master_tx_hash ? getBscScanTxUrl(r.master_tx_hash) : null,
    gasTxHash: r.gas_tx_hash,
    gasTxExplorerUrl: r.gas_tx_hash ? getBscScanTxUrl(r.gas_tx_hash) : null,
    gasBnbSent: r.gas_bnb_sent,
    userTxHash: r.user_tx_hash,
    userTxExplorerUrl: r.user_tx_hash ? getBscScanTxUrl(r.user_tx_hash) : null,
    blockNumber: r.block_number ? Number(r.block_number) : null,
    confirmations: r.confirmations,
    requiredConfirmations: r.required_confirmations,
    status: r.status,
    withdrawalStatus: r.withdrawal_status ?? (r.status === "COMPLETED" ? "Completed" : "Processing"),
    retryCount: r.retry_count,
    errorLog: r.error_log,
    lastCheckedAt: r.last_checked_at ? new Date(r.last_checked_at).toISOString() : null,
    bscscanVerifiedAt: r.bscscan_verified_at
      ? new Date(r.bscscan_verified_at).toISOString()
      : null,
    completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : null,
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

export interface ClientSafePayoutView {
  withdrawalId: string;
  destinationAddress: string;
  destinationExplorerUrl: string;
  amountUsdt: string;
  txHash: string | null;
  txExplorerUrl: string | null;
  confirmations: number;
  requiredConfirmations: number;
  stage: "queued" | "processing" | "completed" | "rejected";
  withdrawalStatus: string;
  estimatedCreditWindow: string;
  lastCheckedAt: string | null;
  completedAt: string | null;
}

/**
 * Strips ALL internal treasury / Master Wallet / Unique Relay / Hop-1 / Gas / raw error fields
 * so end users NEVER see internal wallet architecture or master wallet addresses.
 */
export function toClientSafePayoutView(p: Bep20WithdrawalPayoutView): ClientSafePayoutView {
  const isCompleted = p.status === "COMPLETED" || p.withdrawalStatus === "Completed";
  const isRejected = p.withdrawalStatus === "Rejected";
  const isQueued = p.withdrawalStatus === "Pending" || p.withdrawalStatus === "Under Review";
  const isSafeUserTx = Boolean(p.userTxHash) && p.status !== "FAILED";

  return {
    withdrawalId: p.withdrawalId,
    destinationAddress: p.destinationAddress,
    destinationExplorerUrl: getBscScanAddressUrl(p.destinationAddress),
    amountUsdt: p.amountUsdt,
    txHash: isSafeUserTx ? p.userTxHash : null,
    txExplorerUrl: isSafeUserTx && p.userTxHash ? getBscScanTxUrl(p.userTxHash) : null,
    confirmations: isSafeUserTx ? p.confirmations : 0,
    requiredConfirmations: p.requiredConfirmations,
    stage: isCompleted
      ? "completed"
      : isRejected
      ? "rejected"
      : isQueued
      ? "queued"
      : "processing",
    withdrawalStatus: isCompleted
      ? "Completed"
      : isRejected
      ? "Rejected"
      : isQueued
      ? "Pending"
      : "Processing",
    estimatedCreditWindow: "1–3 minutes",
    lastCheckedAt: p.lastCheckedAt,
    completedAt: p.completedAt,
  };
}

function redactError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw
    .replace(/value="[^"]*"/g, 'value="[REDACTED]"')
    .replace(/0x[0-9a-fA-F]{64}/g, "[REDACTED_KEY]")
    .slice(0, 700);
}

/**
 * Allocates a brand-new unique BIP-44 relay address (`m/44'/60'/0'/1/{index}`) and creates
 * the 2-hop payout record inside the caller's PostgreSQL transaction.
 */
export async function createBep20WithdrawalPayoutRecord(
  client: PoolClient,
  input: {
    withdrawalId: string;
    userId: string;
    destinationAddress: string;
    amountUsdt: string;
    initialWithdrawalStatus?: string;
  }
): Promise<Bep20WithdrawalPayoutView> {
  const env = getEnv();
  const requiredConfirmations = env.BSC_REQUIRED_CONFIRMATIONS || BSC_REQUIRED_CONFIRMATIONS;
  const masterWallet = getMasterSweepWalletAddress() || "UNCONFIGURED_MASTER_WALLET";

  let derived: ReturnType<typeof deriveBep20WithdrawalRelayAddress> | null = null;
  for (let attempt = 0; attempt < 10; attempt++) {
    const seqRes = await client.query<{ idx: string }>(
      `SELECT nextval('public.bep20_withdrawal_address_index_seq')::text AS idx`
    );
    const nextIdx = Number(seqRes.rows[0]!.idx);
    const candidate = deriveBep20WithdrawalRelayAddress(nextIdx);
    const exists = await client.query(
      `SELECT 1 FROM public.bep20_withdrawal_payouts WHERE LOWER(relay_address) = LOWER($1)`,
      [candidate.relayAddress]
    );
    if (!exists.rowCount) {
      derived = candidate;
      break;
    }
  }

  if (!derived) {
    throw new AppError(
      "Unable to derive a unique BIP-44 withdrawal relay address.",
      500,
      "WITHDRAWAL_RELAY_EXHAUSTED"
    );
  }

  const ins = await client.query<RawPayoutRow>(
    `INSERT INTO public.bep20_withdrawal_payouts (
      withdrawal_id, user_id, destination_address, amount_usdt,
      relay_address_index, relay_derivation_path, relay_address,
      master_wallet, required_confirmations, status
    ) VALUES (
      $1, $2, $3, $4,
      $5, $6, $7,
      $8, $9, 'PENDING'
    )
    RETURNING
      id, withdrawal_id, user_id, destination_address, amount_usdt::text,
      relay_address_index::text, relay_derivation_path, relay_address,
      master_wallet, master_tx_hash, gas_tx_hash, gas_bnb_sent::text,
      user_tx_hash, block_number::text, confirmations, required_confirmations,
      status, retry_count, error_log, last_checked_at, bscscan_verified_at,
      completed_at, created_at, updated_at`,
    [
      input.withdrawalId,
      input.userId,
      ethers.getAddress(input.destinationAddress),
      toDbNumeric(d(input.amountUsdt), 18),
      derived.addressIndex,
      derived.derivationPath,
      derived.relayAddress,
      masterWallet,
      requiredConfirmations,
    ]
  );

  return mapPayoutRow({
    ...ins.rows[0]!,
    withdrawal_status: input.initialWithdrawalStatus ?? "Pending",
  });
}

export async function getWithdrawalPayoutView(
  withdrawalId: string,
  ownerUserId?: string
): Promise<Bep20WithdrawalPayoutView | null> {
  const row = await withSystemContext(async (client) => {
    const params: unknown[] = [withdrawalId];
    const ownerClause = ownerUserId ? `AND p.user_id = $2` : "";
    if (ownerUserId) params.push(ownerUserId);

    const res = await client.query<RawPayoutRow>(
      `SELECT
        p.id, p.withdrawal_id, p.user_id, p.destination_address, p.amount_usdt::text,
        p.relay_address_index::text, p.relay_derivation_path, p.relay_address,
        p.master_wallet, p.master_tx_hash, p.gas_tx_hash, p.gas_bnb_sent::text,
        p.user_tx_hash, p.block_number::text, p.confirmations, p.required_confirmations,
        p.status, w.status AS withdrawal_status, p.retry_count, p.error_log,
        p.last_checked_at, p.bscscan_verified_at, p.completed_at, p.created_at, p.updated_at
       FROM public.bep20_withdrawal_payouts p
       JOIN public.crypto_withdrawals w ON w.id = p.withdrawal_id
       WHERE p.withdrawal_id = $1 ${ownerClause}`,
      params
    );
    return res.rows[0] ?? null;
  });

  return row ? mapPayoutRow(row) : null;
}

/**
 * Scans BNB Smart Chain USDT Transfer logs from a specific relay address to the user's
 * beneficiary address to recover a confirmed successful Hop-2 transaction (e.g. if a
 * duplicate tx reverted or a connection timed out after broadcast).
 */
async function findSuccessfulRelayToUserTransferOnChain(input: {
  provider: ethers.JsonRpcProvider;
  relayAddress: string;
  destinationAddress: string;
  minAmountWei: bigint;
  anchorBlock?: number | null;
  latestBlock: number;
}): Promise<{ txHash: string; blockNumber: number; confirmations: number } | null> {
  const usdtContract = getUsdtContractAddress();
  const iface = new ethers.Interface(ERC20_USDT_ABI);
  const fromTopic = ethers.zeroPadValue(ethers.getAddress(input.relayAddress), 32);
  const toTopic = ethers.zeroPadValue(ethers.getAddress(input.destinationAddress), 32);

  const windows: Array<{ fromBlock: number; toBlock: number }> = [];
  if (input.anchorBlock && input.anchorBlock > 0) {
    windows.push({
      fromBlock: Math.max(0, input.anchorBlock - 250),
      toBlock: Math.min(input.latestBlock, input.anchorBlock + 250),
    });
  } else {
    // Search most recent ~2000 blocks (~100 minutes on BSC) in 500-block chunks
    for (let offset = 0; offset < 2000; offset += 500) {
      const toBlock = input.latestBlock - offset;
      const fromBlock = Math.max(0, toBlock - 500);
      if (toBlock < 0) break;
      windows.push({ fromBlock, toBlock });
    }
  }

  for (const w of windows) {
    try {
      const logs = await input.provider.getLogs({
        address: usdtContract,
        fromBlock: w.fromBlock,
        toBlock: w.toBlock,
        topics: [ERC20_TRANSFER_TOPIC, fromTopic, toTopic],
      });

      for (const log of logs) {
        try {
          const parsed = iface.parseLog({
            topics: log.topics as string[],
            data: log.data,
          });
          if (!parsed) continue;
          const amountWei = BigInt(parsed.args[2]);
          if (amountWei < input.minAmountWei) continue;

          const rcpt = await input.provider.getTransactionReceipt(log.transactionHash);
          if (rcpt && rcpt.status === 1) {
            return {
              txHash: log.transactionHash,
              blockNumber: rcpt.blockNumber,
              confirmations: Math.max(1, input.latestBlock - rcpt.blockNumber + 1),
            };
          }
        } catch {
          // ignore unparseable log
        }
      }
    } catch {
      // try next window
    }
  }

  return null;
}

const DISPATCH_IN_PROGRESS_MARKER = "DISPATCH_IN_PROGRESS";

/**
 * Executes the crash-safe, idempotent 2-Hop Automated BEP-20 Payout:
 *  - Hop 1: Master Wallet -> Unique HD Relay Wallet (USDT BEP-20)
 *  - Gas:   Hot Gas Wallet (or Master fallback) -> Unique HD Relay Wallet (micro-BNB)
 *  - Hop 2: Unique HD Relay Wallet -> User Beneficiary Wallet (USDT BEP-20)
 */
export async function executeTwoHopBep20Withdrawal(
  withdrawalId: string
): Promise<Bep20WithdrawalPayoutView | null> {
  const env = getEnv();

  const claimResult = await withSystemContext(async (client) => {
    const res = await client.query<RawPayoutRow>(
      `SELECT
        p.id, p.withdrawal_id, p.user_id, p.destination_address, p.amount_usdt::text,
        p.relay_address_index::text, p.relay_derivation_path, p.relay_address,
        p.master_wallet, p.master_tx_hash, p.gas_tx_hash, p.gas_bnb_sent::text,
        p.user_tx_hash, p.block_number::text, p.confirmations, p.required_confirmations,
        p.status, w.status AS withdrawal_status, w.reviewed_by, r.approved_by,
        p.retry_count, p.error_log,
        p.last_checked_at, p.bscscan_verified_at, p.completed_at, p.created_at, p.updated_at
       FROM public.bep20_withdrawal_payouts p
       JOIN public.crypto_withdrawals w ON w.id = p.withdrawal_id
       LEFT JOIN public.crypto_withdrawal_requests r ON r.withdrawal_id = w.id
       WHERE p.withdrawal_id = $1
       FOR UPDATE OF p`,
      [withdrawalId]
    );
    const row = res.rows[0] ?? null;
    if (!row) return { job: null as RawPayoutRow | null, claimed: false };

    if (row.status === "COMPLETED" || row.withdrawal_status === "Rejected") {
      return { job: row, claimed: false };
    }

    // Do not auto-dispatch withdrawals until Super Admin explicitly confirms/approves them
    if (row.withdrawal_status === "Pending" || row.withdrawal_status === "Under Review") {
      return { job: row, claimed: false };
    }

    // If Hop-2 already has a tx hash, do NOT broadcast again!
    if (row.user_tx_hash) {
      return { job: row, claimed: false };
    }

    // Atomic distributed lease: prevent concurrent double-dispatch across serverless invocations!
    if (
      row.error_log === DISPATCH_IN_PROGRESS_MARKER &&
      row.last_checked_at &&
      Date.now() - new Date(row.last_checked_at).getTime() < 75_000
    ) {
      return { job: row, claimed: false };
    }

    if (!env.BEP20_AUTO_WITHDRAWAL_ENABLED) {
      return { job: row, claimed: false };
    }

    await client.query(
      `UPDATE public.bep20_withdrawal_payouts
       SET error_log = $2,
           last_checked_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [row.id, DISPATCH_IN_PROGRESS_MARKER]
    );

    return { job: row, claimed: true };
  });

  const job = claimResult.job;
  if (!job) {
    return getWithdrawalPayoutView(withdrawalId);
  }

  if (!claimResult.claimed) {
    if (job.user_tx_hash && job.status !== "COMPLETED" && job.withdrawal_status !== "Rejected") {
      return checkBep20WithdrawalOnChain(withdrawalId);
    }
    return mapPayoutRow(job);
  }

  let masterTxHash = job.master_tx_hash;
  let gasTxHash = job.gas_tx_hash;
  let gasBnbSentStr = job.gas_bnb_sent;

  try {
    await withBscProvider(
      async (provider) => {
        const usdtAddress = getUsdtContractAddress();
        const relaySigner = deriveBep20WithdrawalRelaySigner(
          Number(job.relay_address_index),
          provider
        );

        if (relaySigner.address.toLowerCase() !== job.relay_address.toLowerCase()) {
          throw new Error(
            `Derived relay address mismatch for index ${job.relay_address_index}: expected ${job.relay_address}, got ${relaySigner.address}`
          );
        }

        const { signer: masterSigner } = getMasterWalletSigner(provider);
        const masterAddress = ethers.getAddress(masterSigner.address);
        const targetUsdtWei = ethers.parseUnits(
          d(job.amount_usdt).toFixed(6),
          BSC_USDT_DECIMALS
        );

        const usdtRead = new ethers.Contract(usdtAddress, ERC20_USDT_ABI, provider);
        const balanceOfFn = usdtRead.getFunction("balanceOf");

        // Dynamic BSC gas calculation with safe floor
        const feeData = await provider.getFeeData();
        const rawGasPrice = feeData.gasPrice ?? ethers.parseUnits("1", "gwei");
        const minBscGasPrice = ethers.parseUnits("0.1", "gwei");
        const baseGasPrice = rawGasPrice > minBscGasPrice ? rawGasPrice : minBscGasPrice;
        const gasPrice = (baseGasPrice * BigInt(125)) / BigInt(100);
        const erc20GasLimit = BigInt(85_000);
        const dynamicRelayGas = (erc20GasLimit * gasPrice * BigInt(150)) / BigInt(100);
        const minSafeRelayGas = ethers.parseEther("0.00012");
        const minimumRelayBnb =
          dynamicRelayGas > minSafeRelayGas ? dynamicRelayGas : minSafeRelayGas;
        const configuredTargetBnb = ethers.parseEther(
          env.BEP20_SWEEP_MIN_BNB_THRESHOLD || "0.0006"
        );
        const gasTransferFee = (BigInt(21_000) * gasPrice * BigInt(150)) / BigInt(100);

        // ============================================================
        // PRE-CHECK: Did this unique relay wallet ALREADY deliver Hop-2 on-chain?
        // ============================================================
        const latestBlockNow = await provider.getBlockNumber();
        const existingOnChainDelivery = await findSuccessfulRelayToUserTransferOnChain({
          provider,
          relayAddress: relaySigner.address,
          destinationAddress: job.destination_address,
          minAmountWei: targetUsdtWei,
          latestBlock: latestBlockNow,
        });
        if (existingOnChainDelivery) {
          await withSystemContext(async (client) => {
            await client.query(
              `UPDATE public.bep20_withdrawal_payouts
               SET status = 'CONFIRMING',
                   user_tx_hash = $2,
                   block_number = $3,
                   confirmations = $4,
                   error_log = NULL,
                   last_checked_at = NOW(),
                   updated_at = NOW()
               WHERE id = $1`,
              [
                job.id,
                existingOnChainDelivery.txHash,
                existingOnChainDelivery.blockNumber,
                existingOnChainDelivery.confirmations,
              ]
            );
            await client.query(
              `UPDATE public.crypto_withdrawals
               SET status = 'Processing', tx_hash = $2, processed_at = COALESCE(processed_at, NOW())
               WHERE id = $1 AND status NOT IN ('Completed', 'Rejected')`,
              [job.withdrawal_id, existingOnChainDelivery.txHash]
            );
          });
          return;
        }

        // ============================================================
        // HOP 1: Master Wallet -> Unique HD Relay Wallet (USDT BEP-20)
        // ============================================================
        let relayUsdtWei: bigint = await balanceOfFn(relaySigner.address);
        if (relayUsdtWei < targetUsdtWei) {
          const shortfallUsdtWei = targetUsdtWei - relayUsdtWei;
          const [masterUsdtWei, masterBnbWei]: [bigint, bigint] = await Promise.all([
            balanceOfFn(masterAddress),
            provider.getBalance(masterAddress),
          ]);

          if (masterUsdtWei < shortfallUsdtWei) {
            throw new Error(
              `Insufficient USDT in Master Wallet ${masterAddress} (${ethers.formatUnits(masterUsdtWei, BSC_USDT_DECIMALS)} USDT available, need ${ethers.formatUnits(shortfallUsdtWei, BSC_USDT_DECIMALS)} USDT).`
            );
          }
          if (masterBnbWei < minimumRelayBnb) {
            throw new Error(
              `Insufficient BNB gas in Master Wallet ${masterAddress} (${ethers.formatEther(masterBnbWei)} BNB available, need at least ${ethers.formatEther(minimumRelayBnb)} BNB).`
            );
          }

          const masterUsdtWrite = new ethers.Contract(usdtAddress, ERC20_USDT_ABI, masterSigner);
          const masterTransferFn = masterUsdtWrite.getFunction("transfer");
          const hop1Tx: ethers.ContractTransactionResponse = await masterTransferFn(
            relaySigner.address,
            shortfallUsdtWei,
            {
              gasLimit: erc20GasLimit,
              gasPrice,
            }
          );
          masterTxHash = hop1Tx.hash;

          const hop1Receipt = await hop1Tx.wait(1);
          if (!hop1Receipt || hop1Receipt.status !== 1) {
            throw new Error(`Hop-1 Master -> Unique Relay USDT transfer reverted (${hop1Tx.hash}).`);
          }

          // Wait briefly for load-balanced RPC nodes to reflect updated relay USDT balance
          for (let i = 0; i < 6; i++) {
            relayUsdtWei = await balanceOfFn(relaySigner.address);
            if (relayUsdtWei >= targetUsdtWei) break;
            await new Promise((r) => setTimeout(r, 1000));
          }

          await withSystemContext(async (client) => {
            await client.query(
              `UPDATE public.bep20_withdrawal_payouts
               SET status = 'MASTER_SENT',
                   master_wallet = $2,
                   master_tx_hash = $3,
                   error_log = NULL,
                   last_checked_at = NOW(),
                   updated_at = NOW()
               WHERE id = $1`,
              [job.id, masterAddress, masterTxHash]
            );
            await client.query(
              `UPDATE public.crypto_withdrawals
               SET status = 'Processing', processed_at = COALESCE(processed_at, NOW())
               WHERE id = $1 AND status NOT IN ('Completed', 'Rejected')`,
              [job.withdrawal_id]
            );
          });
        }

        // ============================================================
        // GAS STEP: Micro-BNB Gas Top-Up to Unique HD Relay Wallet
        // ============================================================
        const relayBnbWei = await provider.getBalance(relaySigner.address);
        if (relayBnbWei < minimumRelayBnb) {
          // Prefer Hot Gas Wallet; fall back to Master Wallet if Hot Gas Wallet is unavailable or low
          let gasSigner: ethers.Wallet | ethers.HDNodeWallet = masterSigner;
          try {
            const hotGas = getHotGasWalletSigner(provider);
            const hotBal = await provider.getBalance(hotGas.address);
            if (hotBal >= minimumRelayBnb - relayBnbWei + gasTransferFee) {
              gasSigner = hotGas;
            }
          } catch {
            // fallback to masterSigner
          }

          const gasSignerBal = await provider.getBalance(gasSigner.address);
          const desiredRelayBnb =
            configuredTargetBnb > minimumRelayBnb &&
            gasSignerBal >= configuredTargetBnb - relayBnbWei + gasTransferFee * BigInt(2)
              ? configuredTargetBnb
              : minimumRelayBnb;

          const topUpWei = desiredRelayBnb - relayBnbWei;
          if (gasSignerBal < topUpWei + gasTransferFee) {
            throw new Error(
              `Insufficient BNB in gas wallet ${gasSigner.address} (${ethers.formatEther(gasSignerBal)} BNB available, need ${ethers.formatEther(topUpWei + gasTransferFee)} BNB) to fund relay wallet.`
            );
          }

          const gasTx = await gasSigner.sendTransaction({
            to: relaySigner.address,
            value: topUpWei,
            gasLimit: BigInt(21_000),
            gasPrice,
          });
          gasTxHash = gasTx.hash;
          gasBnbSentStr = ethers.formatEther(topUpWei);

          const gasReceipt = await gasTx.wait(1);
          if (!gasReceipt || gasReceipt.status !== 1) {
            throw new Error(`Relay gas funding transaction reverted (${gasTx.hash}).`);
          }

          for (let i = 0; i < 6; i++) {
            const refreshedBnb = await provider.getBalance(relaySigner.address);
            if (refreshedBnb >= minimumRelayBnb) break;
            await new Promise((r) => setTimeout(r, 1000));
          }

          await withSystemContext(async (client) => {
            await client.query(
              `UPDATE public.bep20_withdrawal_payouts
               SET status = 'RELAY_GAS_FUNDED',
                   gas_tx_hash = $2,
                   gas_bnb_sent = $3,
                   error_log = NULL,
                   last_checked_at = NOW(),
                   updated_at = NOW()
               WHERE id = $1`,
              [job.id, gasTxHash, gasBnbSentStr]
            );
          });
        }

        // ============================================================
        // HOP 2: Unique HD Relay Wallet -> User Beneficiary Wallet
        // ============================================================
        const verifiedRelayUsdt: bigint = await balanceOfFn(relaySigner.address);
        if (verifiedRelayUsdt < targetUsdtWei) {
          throw new Error(
            `Unique relay wallet ${relaySigner.address} USDT balance (${ethers.formatUnits(verifiedRelayUsdt, BSC_USDT_DECIMALS)}) is below target ${job.amount_usdt} USDT.`
          );
        }

        const relayUsdtWrite = new ethers.Contract(usdtAddress, ERC20_USDT_ABI, relaySigner);
        const relayTransferFn = relayUsdtWrite.getFunction("transfer");
        const hop2Tx: ethers.ContractTransactionResponse = await relayTransferFn(
          ethers.getAddress(job.destination_address),
          targetUsdtWei,
          {
            gasLimit: erc20GasLimit,
            gasPrice,
          }
        );

        const userTxHash = hop2Tx.hash;

        // Persist immediately after broadcast so 10-second BscScan polling tracks confirmations
        await withSystemContext(async (client) => {
          await client.query(
            `UPDATE public.bep20_withdrawal_payouts
             SET status = 'USER_BROADCASTED',
                 master_wallet = $2,
                 master_tx_hash = COALESCE($3, master_tx_hash),
                 gas_tx_hash = COALESCE($4, gas_tx_hash),
                 gas_bnb_sent = COALESCE($5, gas_bnb_sent),
                 user_tx_hash = $6,
                 error_log = NULL,
                 last_checked_at = NOW(),
                 updated_at = NOW()
             WHERE id = $1`,
            [job.id, masterAddress, masterTxHash, gasTxHash, gasBnbSentStr, userTxHash]
          );

          await client.query(
            `UPDATE public.crypto_withdrawals
             SET status = 'Processing',
                 tx_hash = $2,
                 processed_at = COALESCE(processed_at, NOW())
             WHERE id = $1 AND status NOT IN ('Completed', 'Rejected')`,
            [job.withdrawal_id, userTxHash]
          );

          const reqRes = await client.query<{ id: string }>(
            `UPDATE public.crypto_withdrawal_requests
             SET status = 'Processing',
                 signing_status = 'signed_dispatched',
                 signing_reference = 'bep20_two_hop_relay'
             WHERE withdrawal_id = $1
             RETURNING id`,
            [job.withdrawal_id]
          );

          if (reqRes.rows[0]) {
            await client.query(
              `INSERT INTO public.crypto_withdrawal_transactions (
                withdrawal_request_id, withdrawal_id, network_code, tx_hash,
                required_confirmations, broadcast_provider, status
              ) VALUES ($1, $2, 'BEP20', $3, $4, 'bep20_two_hop_relay', 'broadcasted')
              ON CONFLICT (tx_hash) DO NOTHING`,
              [reqRes.rows[0].id, job.withdrawal_id, userTxHash, job.required_confirmations]
            );

            await recordPaymentAuditLog(client, {
              withdrawalRequestId: reqRes.rows[0].id,
              actorUserId: job.user_id,
              actorType: "signer",
              eventType: "withdrawal.two_hop_broadcasted",
              previousStatus: job.withdrawal_status ?? "Approved",
              newStatus: "Processing",
              txHash: userTxHash,
              amount: job.amount_usdt,
              details: {
                relayAddress: job.relay_address,
                relayDerivationPath: job.relay_derivation_path,
                masterTxHash,
                gasTxHash,
                userTxHash,
              },
            });
          }

          await recordAuditLog(client, {
            actorUserId: job.user_id,
            actorRole: "system",
            eventType: "bep20_withdrawal.two_hop_broadcasted",
            resourceType: "crypto_withdrawal",
            resourceId: job.withdrawal_id,
            details: {
              relayAddress: job.relay_address,
              destinationAddress: job.destination_address,
              amountUsdt: job.amount_usdt,
              masterTxHash,
              gasTxHash,
              userTxHash,
            },
          });
        });
      },
      { timeoutMs: 48_000 }
    );
  } catch (err) {
    const message = redactError(err);
    await withSystemContext(async (client) => {
      await client.query(
        `UPDATE public.bep20_withdrawal_payouts
         SET status = CASE WHEN user_tx_hash IS NOT NULL THEN status ELSE 'FAILED' END,
             master_tx_hash = COALESCE($2, master_tx_hash),
             gas_tx_hash = COALESCE($3, gas_tx_hash),
             gas_bnb_sent = COALESCE($4, gas_bnb_sent),
             retry_count = retry_count + 1,
             error_log = $5,
             last_checked_at = NOW(),
             updated_at = NOW()
         WHERE id = $1`,
        [job.id, masterTxHash, gasTxHash, gasBnbSentStr, message]
      );
    });
  }

  return getWithdrawalPayoutView(withdrawalId);
}

/**
 * Strictly READ-ONLY on-chain verification & self-healing confirmation poller.
 * Queries BSC Mainnet to check confirmations of Hop-2 (`user_tx_hash`) and auto-recovers
 * any confirmed Transfer(Relay -> Beneficiary) if a duplicate tx reverted or timed out.
 * NEVER initiates new on-chain broadcasts (dispatch runs automatically on submit & cron retry).
 */
export async function checkBep20WithdrawalOnChain(
  withdrawalId: string
): Promise<Bep20WithdrawalPayoutView | null> {
  const current = await getWithdrawalPayoutView(withdrawalId);
  if (!current) return null;

  if (current.status === "COMPLETED" || current.withdrawalStatus === "Rejected") {
    return current;
  }

  // Skip RPC polling if explicitly Under Review with no tx broadcast
  if (current.withdrawalStatus === "Under Review" && !current.userTxHash && !current.masterTxHash) {
    return current;
  }

  const usdtContract = getUsdtContractAddress();
  const iface = new ethers.Interface(ERC20_USDT_ABI);
  const targetUsdtWei = ethers.parseUnits(d(current.amountUsdt).toFixed(6), BSC_USDT_DECIMALS);

  // If no user_tx_hash is recorded yet, check whether Relay already delivered USDT on-chain
  if (!current.userTxHash) {
    if (current.masterTxHash || current.status === "MASTER_SENT" || current.status === "RELAY_GAS_FUNDED" || current.status === "FAILED") {
      try {
        const recovered = await withBscProvider(
          async (provider) => {
            const latestBlock = await provider.getBlockNumber();
            return findSuccessfulRelayToUserTransferOnChain({
              provider,
              relayAddress: current.relayAddress,
              destinationAddress: current.destinationAddress,
              minAmountWei: targetUsdtWei,
              latestBlock,
            });
          },
          { timeoutMs: 12_000 }
        );
        if (recovered) {
          await withSystemContext(async (client) => {
            await client.query(
              `UPDATE public.bep20_withdrawal_payouts
               SET user_tx_hash = $2,
                   block_number = $3,
                   confirmations = $4,
                   status = 'CONFIRMING',
                   error_log = NULL,
                   last_checked_at = NOW(),
                   updated_at = NOW()
               WHERE id = $1 AND status <> 'COMPLETED'`,
              [current.id, recovered.txHash, recovered.blockNumber, recovered.confirmations]
            );
            await client.query(
              `UPDATE public.crypto_withdrawals
               SET tx_hash = $2, status = 'Processing', processed_at = COALESCE(processed_at, NOW())
               WHERE id = $1 AND status NOT IN ('Completed', 'Rejected')`,
              [current.withdrawalId, recovered.txHash]
            );
          });
          if (recovered.confirmations >= current.requiredConfirmations) {
            const emailNotify = await finalizeConfirmedBep20Withdrawal({
              withdrawalId: current.withdrawalId,
              payoutId: current.id,
              txHash: recovered.txHash,
              blockNumber: recovered.blockNumber,
              confirmations: recovered.confirmations,
            });
            if (emailNotify) {
              void sendWithdrawalCompletedEmail(emailNotify).catch(() => {});
            }
            // Automatically reclaim leftover BNB gas from this unique relay back to Master Wallet
            void reclaimBnbFromWithdrawalRelay(current.withdrawalId).catch(() => {});
          }
          return getWithdrawalPayoutView(withdrawalId);
        }
      } catch {
        // Non-fatal recovery probe failure
      }
    }
    return current;
  }

  let txHash = current.userTxHash;

  try {
    const check = await withBscProvider(
      async (provider) => {
        const [receipt, latestBlock] = await Promise.all([
          provider.getTransactionReceipt(txHash),
          provider.getBlockNumber(),
        ]);

        if (!receipt) {
          return { mined: false as const, latestBlock };
        }

        const reverted = receipt.status !== 1;
        if (reverted) {
          // Auto-recovery: if a duplicate Hop-2 reverted, check if an earlier Hop-2 from this
          // exact unique relay wallet ALREADY succeeded on BNB Smart Chain!
          const recovered = await findSuccessfulRelayToUserTransferOnChain({
            provider,
            relayAddress: current.relayAddress,
            destinationAddress: current.destinationAddress,
            minAmountWei: targetUsdtWei,
            anchorBlock: receipt.blockNumber,
            latestBlock,
          });
          if (recovered) {
            return {
              mined: true as const,
              reverted: false,
              recoveredTxHash: recovered.txHash,
              transferMatched: true,
              blockNumber: recovered.blockNumber,
              confirmations: recovered.confirmations,
              latestBlock,
            };
          }
        }

        let transferMatched = false;

        if (!reverted) {
          for (const log of receipt.logs) {
            if (log.address.toLowerCase() !== usdtContract.toLowerCase()) continue;
            if (log.topics[0] !== ERC20_TRANSFER_TOPIC) continue;
            try {
              const parsed = iface.parseLog({
                topics: log.topics as string[],
                data: log.data,
              });
              if (
                parsed &&
                String(parsed.args[1]).toLowerCase() ===
                  current.destinationAddress.toLowerCase()
              ) {
                transferMatched = true;
                break;
              }
            } catch {
              // ignore unrelated logs
            }
          }
        }

        const confirmations = Math.max(1, latestBlock - receipt.blockNumber + 1);
        return {
          mined: true as const,
          reverted,
          recoveredTxHash: null as string | null,
          transferMatched,
          blockNumber: receipt.blockNumber,
          confirmations,
          latestBlock,
        };
      },
      { timeoutMs: 14_000 }
    );

    if (!check.mined) {
      await withSystemContext(async (client) => {
        await client.query(
          `UPDATE public.bep20_withdrawal_payouts
           SET last_checked_at = NOW(), updated_at = NOW()
           WHERE id = $1`,
          [current.id]
        );
      });
      return getWithdrawalPayoutView(withdrawalId);
    }

    // If a true succeeded Hop-2 tx was recovered on-chain, replace the reverted tx hash!
    if (check.recoveredTxHash) {
      txHash = check.recoveredTxHash;
      await withSystemContext(async (client) => {
        await client.query(
          `UPDATE public.bep20_withdrawal_payouts
           SET user_tx_hash = $2,
               block_number = $3,
               confirmations = $4,
               status = 'CONFIRMING',
               error_log = NULL,
               last_checked_at = NOW(),
               updated_at = NOW()
           WHERE id = $1 AND status <> 'COMPLETED'`,
          [current.id, txHash, check.blockNumber, check.confirmations]
        );
        await client.query(
          `UPDATE public.crypto_withdrawals
           SET tx_hash = $2
           WHERE id = $1 AND status NOT IN ('Completed', 'Rejected')`,
          [current.withdrawalId, txHash]
        );
      });
    }

    if (check.reverted) {
      await withSystemContext(async (client) => {
        await client.query(
          `UPDATE public.bep20_withdrawal_payouts
           SET status = 'FAILED',
               block_number = $2,
               confirmations = $3,
               error_log = 'Hop-2 USDT transfer reverted on BNB Smart Chain (receipt status = 0). Manual review required.',
               last_checked_at = NOW(),
               updated_at = NOW()
           WHERE id = $1`,
          [current.id, check.blockNumber, check.confirmations]
        );
      });
      return getWithdrawalPayoutView(withdrawalId);
    }

    if (check.confirmations < current.requiredConfirmations) {
      await withSystemContext(async (client) => {
        await client.query(
          `UPDATE public.bep20_withdrawal_payouts
           SET status = 'CONFIRMING',
               block_number = $2,
               confirmations = GREATEST(confirmations, $3),
               bscscan_verified_at = COALESCE(bscscan_verified_at, NOW()),
               error_log = NULL,
               last_checked_at = NOW(),
               updated_at = NOW()
           WHERE id = $1 AND status <> 'COMPLETED'`,
          [current.id, check.blockNumber, check.confirmations]
        );
      });
      return getWithdrawalPayoutView(withdrawalId);
    }

    // Finality reached (>= requiredConfirmations): settle double-entry ledger atomically!
    const emailNotify = await finalizeConfirmedBep20Withdrawal({
      withdrawalId: current.withdrawalId,
      payoutId: current.id,
      txHash,
      blockNumber: check.blockNumber,
      confirmations: check.confirmations,
    });

    if (emailNotify) {
      void sendWithdrawalCompletedEmail(emailNotify).catch(() => {});
    }
    // Automatically reclaim leftover BNB gas from this unique relay back to Master Wallet
    void reclaimBnbFromWithdrawalRelay(current.withdrawalId).catch(() => {});
  } catch {
    // Transient RPC error — leave state intact and retry on next 10s poll
    await withSystemContext(async (client) => {
      await client.query(
        `UPDATE public.bep20_withdrawal_payouts SET last_checked_at = NOW() WHERE id = $1`,
        [current.id]
      );
    });
  }

  return getWithdrawalPayoutView(withdrawalId);
}

/**
 * Atomically settles the double-entry ledger & marks the withdrawal Completed once Hop-2
 * is confirmed on BNB Smart Chain / BscScan. Idempotent via `FOR UPDATE` + referenceId.
 */
export async function finalizeConfirmedBep20Withdrawal(input: {
  withdrawalId: string;
  payoutId: string;
  txHash: string;
  blockNumber: number;
  confirmations: number;
}): Promise<{
  to: string;
  fullName: string;
  amountUsdt: string;
  destinationAddress: string;
  txHash: string;
  bscScanTxUrl: string;
} | null> {
  return withSystemContext(async (client) => {
    const wdRes = await client.query<{
      id: string;
      user_id: string;
      network: string;
      amount: string;
      fee_amount: string;
      net_amount: string;
      destination_address: string;
      status: string;
      email: string;
      full_name: string | null;
    }>(
      `SELECT w.id, w.user_id, w.network, w.amount::text, w.fee_amount::text,
              w.net_amount::text, w.destination_address, w.status,
              u.email, up.full_name
       FROM public.crypto_withdrawals w
       JOIN public.users u ON u.id = w.user_id
       LEFT JOIN public.user_profiles up ON up.user_id = u.id
       WHERE w.id = $1
       FOR UPDATE OF w`,
      [input.withdrawalId]
    );

    const wd = wdRes.rows[0];
    if (!wd) return null;

    if (wd.status === "Completed") {
      await client.query(
        `UPDATE public.bep20_withdrawal_payouts
         SET status = 'COMPLETED',
             block_number = COALESCE(block_number, $2),
             confirmations = GREATEST(confirmations, $3),
             bscscan_verified_at = COALESCE(bscscan_verified_at, NOW()),
             completed_at = COALESCE(completed_at, NOW()),
             last_checked_at = NOW(),
             updated_at = NOW()
         WHERE id = $1`,
        [input.payoutId, input.blockNumber, input.confirmations]
      );
      return null;
    }

    const total = d(wd.amount);
    const fee = d(wd.fee_amount);
    const net = d(wd.net_amount);

    const userRestrictedAcc = await getUserLedgerAccountId(client, wd.user_id, "user_restricted");
    const treasuryAcc = await getSystemLedgerAccountId(client, "platform_treasury_bep20");
    const feeRevenueAcc = await getSystemLedgerAccountId(client, "platform_fee_revenue");

    const legs: Array<{
      accountId: string;
      userId?: string;
      entryType: "DEBIT" | "CREDIT";
      amount: typeof total;
    }> = [
      { accountId: userRestrictedAcc, userId: wd.user_id, entryType: "DEBIT", amount: total },
      { accountId: treasuryAcc, entryType: "CREDIT", amount: net },
    ];
    if (gt(fee, 0)) {
      legs.push({ accountId: feeRevenueAcc, entryType: "CREDIT", amount: fee });
    }

    const settleTx = await postLedgerTransaction(client, {
      referenceId: `WD_SETTLE:${wd.id}`,
      userId: wd.user_id,
      transactionType: "withdrawal_settled",
      amount: total,
      description: `Automated BEP-20 2-Hop Withdrawal Confirmed (${input.txHash.slice(0, 14)}...)`,
      legs,
    });

    if (!settleTx.idempotentHit) {
      await lockAndAdjustWallet(client, wd.user_id, "USDT", {
        restrictedDelta: total.negated(),
      });
    }

    const walletBalRes = await client.query<{ available_balance: string }>(
      `SELECT available_balance::text FROM public.wallets WHERE user_id = $1 AND currency = 'USDT'`,
      [wd.user_id]
    );
    const balanceAfterSql = toDbNumeric(d(walletBalRes.rows[0]?.available_balance ?? "0"), 18);

    await client.query(
      `INSERT INTO public.wallet_ledger (
        user_id, type, status, amount, balance_after, reference_id, tx_hash, metadata
      ) VALUES ($1, 'USDT_BEP20_WITHDRAWAL', 'COMPLETED', $2, $3, $4, $5, $6::jsonb)
      ON CONFLICT (reference_id) DO NOTHING`,
      [
        wd.user_id,
        toDbNumeric(net, 18),
        balanceAfterSql,
        `WD_SETTLE:${wd.id}`,
        input.txHash,
        JSON.stringify({
          withdrawalId: wd.id,
          destinationAddress: wd.destination_address,
          blockNumber: input.blockNumber,
          confirmations: input.confirmations,
        }),
      ]
    );

    await client.query(
      `UPDATE public.crypto_withdrawals
       SET status = 'Completed',
           tx_hash = $1,
           settlement_ledger_transaction_id = $2,
           processed_at = COALESCE(processed_at, NOW()),
           completed_at = NOW()
       WHERE id = $3`,
      [input.txHash, settleTx.transactionId, wd.id]
    );

    await client.query(
      `UPDATE public.bep20_withdrawal_payouts
       SET status = 'COMPLETED',
           user_tx_hash = $4,
           block_number = $2,
           confirmations = GREATEST(confirmations, $3),
           bscscan_verified_at = NOW(),
           last_checked_at = NOW(),
           completed_at = NOW(),
           error_log = NULL,
           updated_at = NOW()
       WHERE id = $1`,
      [input.payoutId, input.blockNumber, input.confirmations, input.txHash]
    );

    await client.query(
      `UPDATE public.crypto_withdrawal_requests
       SET status = 'Completed', signing_status = 'signed_dispatched'
       WHERE withdrawal_id = $1`,
      [wd.id]
    );

    await client.query(
      `UPDATE public.crypto_withdrawal_transactions
       SET status = 'confirmed', confirmations = $2, block_number = $3
       WHERE tx_hash = $1`,
      [input.txHash, input.confirmations, input.blockNumber]
    );

    await dispatchNotification(client, {
      userId: wd.user_id,
      templateCode: "withdrawal_completed",
      category: "withdrawal",
      variables: {
        amount: net.toFixed(2),
        network: "BEP20",
        txHash: input.txHash,
      },
      fallbackTitle: "USDT Withdrawal Confirmed on BscScan",
      fallbackMessage: `Your withdrawal of ${net.toFixed(2)} USDT (BEP-20) has been confirmed on BNB Smart Chain. TX: ${input.txHash}`,
    });

    await recordAuditLog(client, {
      actorUserId: wd.user_id,
      actorRole: "system",
      eventType: "bep20_withdrawal.completed_on_chain",
      resourceType: "crypto_withdrawal",
      resourceId: wd.id,
      details: {
        txHash: input.txHash,
        blockNumber: input.blockNumber,
        confirmations: input.confirmations,
        netAmount: net.toString(),
      },
    });

    return {
      to: wd.email,
      fullName: wd.full_name || wd.email.split("@")[0] || "Client",
      amountUsdt: net.toFixed(2),
      destinationAddress: wd.destination_address,
      txHash: input.txHash,
      bscScanTxUrl: getBscScanTxUrl(input.txHash),
    };
  });
}

/**
 * Advances all queued & in-flight automatic 2-hop BEP-20 withdrawals (invoked by background cron / admin):
 *  - Unbroadcasted Pending/Approved/Processing payouts -> automatically dispatches via executeTwoHopBep20Withdrawal
 *  - Broadcasted payouts -> checks confirmations via checkBep20WithdrawalOnChain & settles on finality
 */
export async function processPendingBep20Withdrawals(limit = 15): Promise<{
  checked: number;
  completed: number;
  broadcasted: number;
  failed: number;
}> {
  await ensureWithdrawalMigration0015();
  const jobs = await withSystemContext(async (client) => {
    const schemaCheck = await client.query<{ has_payouts: boolean }>(
      `SELECT (to_regclass('public.bep20_withdrawal_payouts') IS NOT NULL) AS has_payouts`
    );
    if (!schemaCheck.rows[0]?.has_payouts) {
      return [];
    }
    const res = await client.query<{
      withdrawal_id: string;
      has_user_tx: boolean;
    }>(
      `SELECT
         p.withdrawal_id,
         (p.user_tx_hash IS NOT NULL) AS has_user_tx
       FROM public.bep20_withdrawal_payouts p
       JOIN public.crypto_withdrawals w ON w.id = p.withdrawal_id
       WHERE w.status IN ('Approved', 'Processing')
         AND p.status <> 'COMPLETED'
         AND (
           p.user_tx_hash IS NOT NULL
           OR (
             p.status IN ('PENDING', 'MASTER_SENT', 'RELAY_GAS_FUNDED', 'FAILED')
             AND p.retry_count < 5
             AND (
               p.error_log IS DISTINCT FROM $2
               OR p.last_checked_at IS NULL
               OR p.last_checked_at < NOW() - INTERVAL '75 seconds'
             )
           )
         )
       ORDER BY p.updated_at ASC
       LIMIT $1`,
      [limit, DISPATCH_IN_PROGRESS_MARKER]
    );
    return res.rows;
  });

  let completed = 0;
  let broadcasted = 0;
  let failed = 0;

  for (const item of jobs) {
    const view = item.has_user_tx
      ? await checkBep20WithdrawalOnChain(item.withdrawal_id)
      : await executeTwoHopBep20Withdrawal(item.withdrawal_id);
    if (!view) continue;
    if (view.status === "COMPLETED") completed += 1;
    else if (view.status === "USER_BROADCASTED" || view.status === "CONFIRMING") broadcasted += 1;
    else if (view.status === "FAILED") failed += 1;
  }

  return { checked: jobs.length, completed, broadcasted, failed };
}

export interface WithdrawalTreasuryHealth {
  chainId: number;
  autoWithdrawalEnabled: boolean;
  masterWalletAddress: string | null;
  masterWalletExplorerUrl: string | null;
  masterSignerConfigured: boolean;
  masterSignerSource: string | null;
  masterSignerError: string | null;
  masterUsdtBalance: string | null;
  masterBnbBalance: string | null;
  hotGasAddress: string | null;
  hotGasBnbBalance: string | null;
}

/**
 * Fetches live Master Wallet USDT/BNB balances and Hot Gas Wallet BNB balance for Admin Withdrawals.
 */
export async function getWithdrawalTreasuryHealth(): Promise<WithdrawalTreasuryHealth> {
  const env = getEnv();
  const signerProbe = inspectMasterWalletSignerConfig();
  const masterAddr = signerProbe.masterAddress;
  let hotGasAddress: string | null = null;
  try {
    hotGasAddress = ethers.getAddress(getHotGasWalletSigner().address);
  } catch {
    hotGasAddress = null;
  }

  const base: WithdrawalTreasuryHealth = {
    chainId: BSC_MAINNET_CHAIN_ID,
    autoWithdrawalEnabled: env.BEP20_AUTO_WITHDRAWAL_ENABLED,
    masterWalletAddress: masterAddr,
    masterWalletExplorerUrl: masterAddr ? getBscScanAddressUrl(masterAddr) : null,
    masterSignerConfigured: signerProbe.configured,
    masterSignerSource: signerProbe.source,
    masterSignerError: signerProbe.configured ? null : (signerProbe.reason ?? null),
    masterUsdtBalance: null,
    masterBnbBalance: null,
    hotGasAddress,
    hotGasBnbBalance: null,
  };

  if (!masterAddr && !hotGasAddress) return base;

  try {
    await withBscProvider(
      async (provider) => {
        const usdt = new ethers.Contract(getUsdtContractAddress(), ERC20_USDT_ABI, provider);
        const balanceOfFn = usdt.getFunction("balanceOf");
        if (masterAddr) {
          const [uBal, bBal]: [bigint, bigint] = await Promise.all([
            balanceOfFn(masterAddr),
            provider.getBalance(masterAddr),
          ]);
          base.masterUsdtBalance = ethers.formatUnits(uBal, BSC_USDT_DECIMALS);
          base.masterBnbBalance = ethers.formatEther(bBal);
        }
        if (hotGasAddress) {
          const gBal = await provider.getBalance(hotGasAddress);
          base.hotGasBnbBalance = ethers.formatEther(gBal);
        }
      },
      { timeoutMs: 10_000 }
    );
  } catch {
    // Non-fatal telemetry failure
  }

  return base;
}

export interface WithdrawalBnbReclaimResult {
  withdrawalId: string;
  relayAddress: string;
  masterWallet: string;
  status: "RECLAIMED" | "NO_RECLAIMABLE_BNB" | "SKIPPED_ACTIVE" | "FAILED";
  bnbBalanceBefore: string;
  amountReclaimedBnb?: string;
  txHash?: string;
  explorerTxUrl?: string;
  error?: string;
}

/**
 * Reclaims 100% of leftover native BNB (`balance - exact 21,000 gas fee`) from a unique
 * withdrawal relay address (`m/44'/60'/0'/1/{index}`) back to `MASTER_SWEEP_WALLET_ADDRESS`.
 * Refuses to drain any relay wallet that still holds USDT or has an unbroadcasted Hop-2.
 */
export async function reclaimBnbFromWithdrawalRelay(
  withdrawalId: string,
  adminUserId?: string
): Promise<WithdrawalBnbReclaimResult> {
  const targetMaster = getMasterSweepWalletAddress();
  if (!targetMaster) {
    return {
      withdrawalId,
      relayAddress: "",
      masterWallet: "",
      status: "FAILED",
      bnbBalanceBefore: "0",
      error: "MASTER_SWEEP_WALLET_ADDRESS is not configured.",
    };
  }

  const row = await withSystemContext(async (client) => {
    const schemaCheck = await client.query<{ has_payouts: boolean }>(
      `SELECT (to_regclass('public.bep20_withdrawal_payouts') IS NOT NULL) AS has_payouts`
    );
    if (!schemaCheck.rows[0]?.has_payouts) return null;

    const res = await client.query<{
      id: string;
      withdrawal_id: string;
      relay_address_index: string;
      relay_address: string;
      status: Bep20WithdrawalPayoutStatus;
      user_tx_hash: string | null;
      withdrawal_status: string;
    }>(
      `SELECT p.id, p.withdrawal_id, p.relay_address_index::text, p.relay_address,
              p.status, p.user_tx_hash, w.status AS withdrawal_status
       FROM public.bep20_withdrawal_payouts p
       JOIN public.crypto_withdrawals w ON w.id = p.withdrawal_id
       WHERE p.withdrawal_id = $1`,
      [withdrawalId]
    );
    return res.rows[0] ?? null;
  });

  if (!row) {
    return {
      withdrawalId,
      relayAddress: "",
      masterWallet: targetMaster,
      status: "FAILED",
      bnbBalanceBefore: "0",
      error: "Withdrawal relay payout record not found.",
    };
  }

  // Safety guard: never drain gas while Hop-1 -> Hop-2 is still in progress
  const isBusyRelay =
    !row.user_tx_hash &&
    (row.status === "MASTER_SENT" || row.status === "RELAY_GAS_FUNDED") &&
    row.withdrawal_status !== "Rejected";
  if (isBusyRelay) {
    return {
      withdrawalId: row.withdrawal_id,
      relayAddress: row.relay_address,
      masterWallet: targetMaster,
      status: "SKIPPED_ACTIVE",
      bnbBalanceBefore: "0",
      error: "Relay wallet still has an active unbroadcasted USDT payout — skipping gas reclaim.",
    };
  }

  try {
    const outcome = await withBscProvider(
      async (provider) => {
        const relaySigner = deriveBep20WithdrawalRelaySigner(
          Number(row.relay_address_index),
          provider
        );
        if (relaySigner.address.toLowerCase() !== row.relay_address.toLowerCase()) {
          throw new Error(
            `Derived relay address mismatch for index ${row.relay_address_index}.`
          );
        }

        // Double-check on-chain: do NOT drain gas if relay wallet still holds USDT that needs sweeping
        const usdt = new ethers.Contract(getUsdtContractAddress(), ERC20_USDT_ABI, provider);
        const [usdtWei, balanceWei, feeData]: [bigint, bigint, ethers.FeeData] = await Promise.all([
          usdt.getFunction("balanceOf")(relaySigner.address),
          provider.getBalance(relaySigner.address),
          provider.getFeeData(),
        ]);

        const balanceBnb = ethers.formatEther(balanceWei);
        if (usdtWei > BigInt(0)) {
          return {
            status: "SKIPPED_ACTIVE" as const,
            bnbBalanceBefore: balanceBnb,
            error: `Relay wallet still holds ${ethers.formatUnits(usdtWei, BSC_USDT_DECIMALS)} USDT — keeping BNB gas until USDT is cleared.`,
          };
        }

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
            error: `Relay holds ${balanceBnb} BNB, which is not enough to cover the ~${ethers.formatEther(gasFeeWei)} BNB transfer gas fee.`,
          };
        }

        const sendValueWei = balanceWei - gasFeeWei;
        const tx = await relaySigner.sendTransaction({
          to: targetMaster,
          value: sendValueWei,
          gasLimit,
          gasPrice,
        });

        const receipt = await tx.wait(1);
        if (!receipt || receipt.status !== 1) {
          throw new Error(`Withdrawal relay BNB reclaim transaction reverted (${tx.hash}).`);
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
          `UPDATE public.bep20_withdrawal_payouts
           SET bnb_reclaim_tx_hash = $2,
               bnb_reclaimed_amount = COALESCE(bnb_reclaimed_amount, 0) + $3::numeric,
               bnb_reclaimed_at = NOW(),
               updated_at = NOW()
           WHERE id = $1`,
          [row.id, outcome.txHash, outcome.amountReclaimedBnb]
        );

        await recordAuditLog(client, {
          actorUserId: adminUserId ?? null,
          actorRole: adminUserId ? "super_admin" : "system",
          eventType: "bep20_withdrawal.bnb_reclaimed_to_master",
          resourceType: "crypto_withdrawal",
          resourceId: row.withdrawal_id,
          details: {
            relayAddress: row.relay_address,
            masterWallet: targetMaster,
            bnbBalanceBefore: outcome.bnbBalanceBefore,
            amountReclaimedBnb: outcome.amountReclaimedBnb,
            txHash: outcome.txHash,
          },
        });
      });
    }

    return {
      withdrawalId: row.withdrawal_id,
      relayAddress: row.relay_address,
      masterWallet: targetMaster,
      ...outcome,
    };
  } catch (err) {
    return {
      withdrawalId: row.withdrawal_id,
      relayAddress: row.relay_address,
      masterWallet: targetMaster,
      status: "FAILED",
      bnbBalanceBefore: "0",
      error: redactError(err),
    };
  }
}

export interface WithdrawalRelaysBnbSummary {
  totalBnbBalance: string;
  addressesWithBnbCount: number;
  reclaimableAddressesCount: number;
  totalScannedAddresses: number;
  estimatedGasFeeBnb: string;
  balancesByWithdrawal: Record<string, string>;
}

/**
 * Fetches live on-chain native BNB balances across all unique BIP-44 withdrawal relay addresses.
 */
export async function getWithdrawalRelaysBnbSummary(
  limit = 200
): Promise<WithdrawalRelaysBnbSummary> {
  const rows = await withSystemContext(async (client) => {
    const schemaCheck = await client.query<{ has_payouts: boolean }>(
      `SELECT (to_regclass('public.bep20_withdrawal_payouts') IS NOT NULL) AS has_payouts`
    );
    if (!schemaCheck.rows[0]?.has_payouts) return [];

    const res = await client.query<{
      withdrawal_id: string;
      relay_address: string;
      is_busy: boolean;
    }>(
      `SELECT
        p.withdrawal_id,
        p.relay_address,
        (
          p.user_tx_hash IS NULL
          AND p.status IN ('MASTER_SENT', 'RELAY_GAS_FUNDED')
          AND w.status <> 'Rejected'
        ) AS is_busy
       FROM public.bep20_withdrawal_payouts p
       JOIN public.crypto_withdrawals w ON w.id = p.withdrawal_id
       ORDER BY p.created_at DESC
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
      balancesByWithdrawal: {},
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
      const balancesByWithdrawal: Record<string, string> = {};

      const batchSize = 15;
      for (let i = 0; i < rows.length; i += batchSize) {
        const chunk = rows.slice(i, i + batchSize);
        const results = await Promise.all(
          chunk.map(async (r) => {
            try {
              const bal = await provider.getBalance(r.relay_address);
              return { r, bal };
            } catch {
              return { r, bal: BigInt(0) };
            }
          })
        );
        for (const { r, bal } of results) {
          balancesByWithdrawal[r.withdrawal_id] = ethers.formatEther(bal);
          if (bal > BigInt(0)) {
            totalWei += bal;
            addressesWithBnbCount += 1;
            if (bal > gasFeeWei && !r.is_busy) {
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
        balancesByWithdrawal,
      };
    },
    { timeoutMs: 25_000 }
  );
}

export interface BulkWithdrawalBnbReclaimSummary {
  scannedAddresses: number;
  fundedAddresses: number;
  reclaimedCount: number;
  totalReclaimedBnb: string;
  skippedCount: number;
  errors: string[];
  results: WithdrawalBnbReclaimResult[];
}

/**
 * Automatically sweeps leftover native BNB from ALL idle/completed unique withdrawal relay
 * wallets (`m/44'/60'/0'/1/{index}`) back to `MASTER_SWEEP_WALLET_ADDRESS`.
 */
export async function reclaimAllWithdrawalRelaysBnbToMaster(
  adminUserId?: string,
  limit = 200
): Promise<BulkWithdrawalBnbReclaimSummary> {
  const summary: BulkWithdrawalBnbReclaimSummary = {
    scannedAddresses: 0,
    fundedAddresses: 0,
    reclaimedCount: 0,
    totalReclaimedBnb: "0",
    skippedCount: 0,
    errors: [],
    results: [],
  };

  const bnbScan = await getWithdrawalRelaysBnbSummary(limit);
  summary.scannedAddresses = bnbScan.totalScannedAddresses;
  summary.fundedAddresses = bnbScan.addressesWithBnbCount;

  const minGasWei = ethers.parseEther(bnbScan.estimatedGasFeeBnb || "0.0000025");
  let totalReclaimedWei = BigInt(0);

  for (const [withdrawalId, bnbStr] of Object.entries(bnbScan.balancesByWithdrawal)) {
    const balWei = ethers.parseEther(bnbStr || "0");
    if (balWei <= minGasWei) continue;

    const res = await reclaimBnbFromWithdrawalRelay(withdrawalId, adminUserId);
    summary.results.push(res);
    if (res.status === "RECLAIMED" && res.amountReclaimedBnb) {
      summary.reclaimedCount += 1;
      totalReclaimedWei += ethers.parseEther(res.amountReclaimedBnb);
    } else if (res.status === "FAILED" && res.error) {
      summary.errors.push(`${res.relayAddress || withdrawalId}: ${res.error}`);
    } else {
      summary.skippedCount += 1;
    }
  }

  summary.totalReclaimedBnb = ethers.formatEther(totalReclaimedWei);
  return summary;
}
