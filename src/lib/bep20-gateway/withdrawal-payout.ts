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
 * Executes the crash-safe, idempotent 2-Hop Automated BEP-20 Payout:
 *  - Hop 1: Master Wallet -> Unique HD Relay Wallet (USDT BEP-20)
 *  - Gas:   Hot Gas Wallet (or Master fallback) -> Unique HD Relay Wallet (micro-BNB)
 *  - Hop 2: Unique HD Relay Wallet -> User Beneficiary Wallet (USDT BEP-20)
 */
export async function executeTwoHopBep20Withdrawal(
  withdrawalId: string
): Promise<Bep20WithdrawalPayoutView | null> {
  const env = getEnv();

  const job = await withSystemContext(async (client) => {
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
       FOR UPDATE OF p SKIP LOCKED`,
      [withdrawalId]
    );
    return res.rows[0] ?? null;
  });

  if (!job) {
    return getWithdrawalPayoutView(withdrawalId);
  }

  if (job.status === "COMPLETED") {
    return mapPayoutRow(job);
  }

  if (job.withdrawal_status === "Rejected") {
    return mapPayoutRow(job);
  }

  // HARD SECURITY GATE: NEVER execute on-chain transfer until Super Admin has confirmed & approved!
  const superAdminConfirmed =
    (job.withdrawal_status === "Approved" || job.withdrawal_status === "Processing") &&
    Boolean(job.reviewed_by || job.approved_by);

  if (!superAdminConfirmed) {
    return mapPayoutRow(job);
  }

  // If Hop-2 has already been broadcast, NEVER broadcast a second time — verify on-chain instead!
  if (job.user_tx_hash) {
    return checkBep20WithdrawalOnChain(withdrawalId);
  }

  if (!env.BEP20_AUTO_WITHDRAWAL_ENABLED) {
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
 * Queries BSC Mainnet & optional BscScan API to verify completion of Hop-2 (`user_tx_hash`).
 * Called every 10 seconds by the live withdrawal tracker UI and by background sync crons.
 * Automatically finalizes ledger settlement when `confirmations >= required_confirmations`.
 */
export async function checkBep20WithdrawalOnChain(
  withdrawalId: string
): Promise<Bep20WithdrawalPayoutView | null> {
  const current = await getWithdrawalPayoutView(withdrawalId);
  if (!current) return null;

  if (current.status === "COMPLETED" || current.withdrawalStatus === "Rejected") {
    return current;
  }

  // Do NOT trigger on-chain dispatch while awaiting Super Admin confirmation!
  if (current.withdrawalStatus === "Pending" || current.withdrawalStatus === "Under Review") {
    return current;
  }

  // Once Super Admin confirmed (Approved / Processing), advance any unbroadcasted hop
  if (
    !current.userTxHash &&
    (current.withdrawalStatus === "Approved" || current.withdrawalStatus === "Processing") &&
    (current.status === "PENDING" ||
      current.status === "MASTER_SENT" ||
      current.status === "RELAY_GAS_FUNDED") &&
    current.retryCount < 3
  ) {
    return executeTwoHopBep20Withdrawal(withdrawalId);
  }

  if (!current.userTxHash) {
    await withSystemContext(async (client) => {
      await client.query(
        `UPDATE public.bep20_withdrawal_payouts SET last_checked_at = NOW() WHERE id = $1`,
        [current.id]
      );
    });
    return getWithdrawalPayoutView(withdrawalId);
  }

  const txHash = current.userTxHash;
  const usdtContract = getUsdtContractAddress();
  const iface = new ethers.Interface(ERC20_USDT_ABI);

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
          transferMatched,
          blockNumber: receipt.blockNumber,
          confirmations,
          latestBlock,
        };
      },
      { timeoutMs: 12_000 }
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
           block_number = $2,
           confirmations = GREATEST(confirmations, $3),
           bscscan_verified_at = NOW(),
           last_checked_at = NOW(),
           completed_at = NOW(),
           error_log = NULL,
           updated_at = NOW()
       WHERE id = $1`,
      [input.payoutId, input.blockNumber, input.confirmations]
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
 * Polls and advances all in-flight 2-hop BEP-20 withdrawals (invoked by background cron / admin).
 */
export async function processPendingBep20Withdrawals(limit = 15): Promise<{
  checked: number;
  completed: number;
  broadcasted: number;
  failed: number;
}> {
  await ensureWithdrawalMigration0015();
  const ids = await withSystemContext(async (client) => {
    const schemaCheck = await client.query<{ has_payouts: boolean }>(
      `SELECT (to_regclass('public.bep20_withdrawal_payouts') IS NOT NULL) AS has_payouts`
    );
    if (!schemaCheck.rows[0]?.has_payouts) {
      return [];
    }
    const res = await client.query<{ withdrawal_id: string }>(
      `SELECT p.withdrawal_id
       FROM public.bep20_withdrawal_payouts p
       JOIN public.crypto_withdrawals w ON w.id = p.withdrawal_id
       WHERE p.status IN ('PENDING', 'MASTER_SENT', 'RELAY_GAS_FUNDED', 'USER_BROADCASTED', 'CONFIRMING')
         AND w.status IN ('Approved', 'Processing')
         AND w.reviewed_by IS NOT NULL
       ORDER BY p.updated_at ASC
       LIMIT $1`,
      [limit]
    );
    return res.rows.map((r) => r.withdrawal_id);
  });

  let completed = 0;
  let broadcasted = 0;
  let failed = 0;

  for (const withdrawalId of ids) {
    const view = await checkBep20WithdrawalOnChain(withdrawalId);
    if (!view) continue;
    if (view.status === "COMPLETED") completed += 1;
    else if (view.status === "USER_BROADCASTED" || view.status === "CONFIRMING") broadcasted += 1;
    else if (view.status === "FAILED") failed += 1;
  }

  return { checked: ids.length, completed, broadcasted, failed };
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
