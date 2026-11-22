import type { PoolClient } from "pg";
import { withSystemContext, withUserContext } from "@/lib/db/pool";
import { getEnv } from "@/lib/env";
import { d, toDbNumeric } from "@/lib/math/decimal";
import { generateDepositQrDataUrl as generateQrDataUrl } from "@/lib/gateway/qrcode";
import { recordAuditLog } from "@/lib/audit/logger";
import { AppError } from "@/lib/security/http";
import {
  BSC_MAINNET_CHAIN_ID,
  BSC_REQUIRED_CONFIRMATIONS,
  DEFAULT_SESSION_MINUTES,
  getBscScanAddressUrl,
  getBscScanTxUrl,
  getUsdtContractAddress,
} from "@/lib/bep20-gateway/config";
import { deriveBep20SessionAddress } from "@/lib/bep20-gateway/hd-wallet";

export type DepositSessionStatus =
  | "AWAITING_PAYMENT"
  | "DETECTED"
  | "PAID"
  | "EXPIRED";

export type SweepRecordStatus =
  | "PENDING"
  | "GAS_FUNDED"
  | "SWEPT_TO_MASTER"
  | "FAILED";

export interface DepositSessionView {
  id: string;
  userId: string;
  addressIndex: number;
  derivationPath: string;
  depositAddress: string;
  expectedAmount: string | null;
  amountDetected: string;
  confirmations: number;
  requiredConfirmations: number;
  status: DepositSessionStatus;
  txHash: string | null;
  fromAddress: string | null;
  blockNumber: number | null;
  expiresAt: string;
  remainingSeconds: number;
  detectedAt: string | null;
  paidAt: string | null;
  createdAt: string;
  network: "BEP20";
  chainId: number;
  usdtContract: string;
  qrDataUrl?: string;
  explorerAddressUrl: string;
  explorerTxUrl: string | null;
  sweepStatus?: SweepRecordStatus | null;
  sweepTxHash?: string | null;
  sweepExplorerUrl?: string | null;
  canAutoSweep?: boolean;
}

interface RawSessionRow {
  id: string;
  user_id: string;
  address_index: string;
  derivation_path: string;
  deposit_address: string;
  expected_amount: string | null;
  amount_detected: string;
  confirmations: number;
  required_confirmations: number;
  status: DepositSessionStatus;
  tx_hash: string | null;
  from_address: string | null;
  block_number: string | null;
  expires_at: string;
  detected_at: string | null;
  paid_at: string | null;
  created_at: string;
  sweep_status?: SweepRecordStatus | null;
  sweep_tx_hash?: string | null;
}

function mapSessionRow(row: RawSessionRow): DepositSessionView {
  const expiresMs = new Date(row.expires_at).getTime();
  const remainingSeconds =
    row.status === "AWAITING_PAYMENT"
      ? Math.max(0, Math.floor((expiresMs - Date.now()) / 1000))
      : 0;

  return {
    id: row.id,
    userId: row.user_id,
    addressIndex: Number(row.address_index),
    derivationPath: row.derivation_path,
    depositAddress: row.deposit_address,
    expectedAmount: row.expected_amount,
    amountDetected: row.amount_detected,
    confirmations: row.confirmations,
    requiredConfirmations: row.required_confirmations,
    status: row.status,
    txHash: row.tx_hash,
    fromAddress: row.from_address,
    blockNumber: row.block_number ? Number(row.block_number) : null,
    expiresAt: new Date(row.expires_at).toISOString(),
    remainingSeconds,
    detectedAt: row.detected_at ? new Date(row.detected_at).toISOString() : null,
    paidAt: row.paid_at ? new Date(row.paid_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    network: "BEP20",
    chainId: BSC_MAINNET_CHAIN_ID,
    usdtContract: getUsdtContractAddress(),
    explorerAddressUrl: getBscScanAddressUrl(row.deposit_address),
    explorerTxUrl: row.tx_hash ? getBscScanTxUrl(row.tx_hash) : null,
    sweepStatus: row.sweep_status ?? null,
    sweepTxHash: row.sweep_tx_hash ?? null,
    sweepExplorerUrl: row.sweep_tx_hash ? getBscScanTxUrl(row.sweep_tx_hash) : null,
  };
}

export async function expireOverdueDepositSessions(client: PoolClient): Promise<number> {
  const res = await client.query(
    `UPDATE public.deposit_sessions
     SET status = 'EXPIRED', updated_at = NOW()
     WHERE status = 'AWAITING_PAYMENT'
       AND expires_at <= NOW()
       AND amount_detected = 0
       AND tx_hash IS NULL`
  );
  return res.rowCount ?? 0;
}

/**
 * Generates a brand-new, unused BIP-44 HD BEP-20 deposit address (`m/44'/60'/0'/0/{index}`)
 * with a strict 10-minute reverse countdown session.
 */
export async function generateBep20DepositSession(
  userId: string,
  expectedAmount?: string | number | null,
  meta?: { ipAddress?: string; userAgent?: string }
): Promise<DepositSessionView> {
  const env = getEnv();
  const ttlMinutes = env.BEP20_DEPOSIT_SESSION_MINUTES || DEFAULT_SESSION_MINUTES;
  const requiredConfs = env.BSC_REQUIRED_CONFIRMATIONS || BSC_REQUIRED_CONFIRMATIONS;

  let normalizedExpected: string | null = null;
  if (expectedAmount !== undefined && expectedAmount !== null && String(expectedAmount).trim() !== "") {
    const parsed = d(expectedAmount);
    if (parsed.lte(0)) {
      throw new AppError("Expected deposit amount must be greater than zero.", 400, "INVALID_AMOUNT");
    }
    normalizedExpected = toDbNumeric(parsed, 18);
  }

  const created = await withSystemContext(async (client) => {
    await expireOverdueDepositSessions(client);

    // Expire any stale AWAITING_PAYMENT session from this user so they have one clean active timer
    await client.query(
      `UPDATE public.deposit_sessions
       SET status = 'EXPIRED', updated_at = NOW()
       WHERE user_id = $1 AND status = 'AWAITING_PAYMENT' AND expires_at <= NOW()`,
      [userId]
    );

    let derived: ReturnType<typeof deriveBep20SessionAddress> | null = null;
    for (let attempt = 0; attempt < 10; attempt++) {
      const seqRes = await client.query<{ idx: string }>(
        `SELECT nextval('public.bep20_deposit_address_index_seq')::text AS idx`
      );
      const nextIdx = Number(seqRes.rows[0]!.idx);
      const candidate = deriveBep20SessionAddress(nextIdx);
      const exists = await client.query(
        `SELECT 1 FROM public.deposit_sessions WHERE LOWER(deposit_address) = LOWER($1)`,
        [candidate.depositAddress]
      );
      if (!exists.rowCount) {
        derived = candidate;
        break;
      }
    }

    if (!derived) {
      throw new AppError(
        "Unable to derive a unique unused BEP-20 HD address.",
        500,
        "HD_ADDRESS_EXHAUSTED"
      );
    }

    const ins = await client.query<RawSessionRow>(
      `INSERT INTO public.deposit_sessions (
        user_id, address_index, derivation_path, deposit_address,
        expected_amount, required_confirmations, status, expires_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, 'AWAITING_PAYMENT', NOW() + ($7::text || ' minutes')::interval
      )
      RETURNING
        id, user_id, address_index::text, derivation_path, deposit_address,
        expected_amount::text, amount_detected::text, confirmations,
        required_confirmations, status, tx_hash, from_address,
        block_number::text, expires_at, detected_at, paid_at, created_at`,
      [
        userId,
        derived.addressIndex,
        derived.derivationPath,
        derived.depositAddress,
        normalizedExpected,
        requiredConfs,
        String(ttlMinutes),
      ]
    );

    const row = ins.rows[0]!;

    await recordAuditLog(client, {
      actorUserId: userId,
      actorRole: "user",
      eventType: "bep20_gateway.session_generated",
      resourceType: "deposit_session",
      resourceId: row.id,
      details: {
        addressIndex: derived.addressIndex,
        derivationPath: derived.derivationPath,
        depositAddress: derived.depositAddress,
        expectedAmount: normalizedExpected,
        ttlMinutes,
      },
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    return { row, canAutoSweep: derived.canAutoSweep };
  });

  const view = mapSessionRow(created.row);
  view.qrDataUrl = await generateQrDataUrl(view.depositAddress);
  view.canAutoSweep = created.canAutoSweep;
  return view;
}

export async function getUserDepositSession(
  userId: string,
  sessionId: string,
  includeQr = false
): Promise<DepositSessionView> {
  const row = await withSystemContext(async (client) => {
    await expireOverdueDepositSessions(client);
    const res = await client.query<RawSessionRow>(
      `SELECT
        ds.id, ds.user_id, ds.address_index::text, ds.derivation_path, ds.deposit_address,
        ds.expected_amount::text, ds.amount_detected::text, ds.confirmations,
        ds.required_confirmations, ds.status, ds.tx_hash, ds.from_address,
        ds.block_number::text, ds.expires_at, ds.detected_at, ds.paid_at, ds.created_at,
        sr.status AS sweep_status, sr.sweep_tx_hash
       FROM public.deposit_sessions ds
       LEFT JOIN public.sweep_records sr ON sr.session_id = ds.id
       WHERE ds.id = $1 AND ds.user_id = $2`,
      [sessionId, userId]
    );
    return res.rows[0] ?? null;
  });

  if (!row) {
    throw new AppError("Deposit session not found.", 404, "SESSION_NOT_FOUND");
  }

  const view = mapSessionRow(row);
  if (includeQr && view.status !== "EXPIRED") {
    view.qrDataUrl = await generateQrDataUrl(view.depositAddress);
  }
  return view;
}

export async function getLatestActiveUserSession(
  userId: string
): Promise<DepositSessionView | null> {
  const row = await withSystemContext(async (client) => {
    await expireOverdueDepositSessions(client);
    const res = await client.query<RawSessionRow>(
      `SELECT
        id, user_id, address_index::text, derivation_path, deposit_address,
        expected_amount::text, amount_detected::text, confirmations,
        required_confirmations, status, tx_hash, from_address,
        block_number::text, expires_at, detected_at, paid_at, created_at
       FROM public.deposit_sessions
       WHERE user_id = $1
         AND status IN ('AWAITING_PAYMENT', 'DETECTED')
       ORDER BY created_at DESC
       LIMIT 1`,
      [userId]
    );
    return res.rows[0] ?? null;
  });

  if (!row) return null;
  const view = mapSessionRow(row);
  view.qrDataUrl = await generateQrDataUrl(view.depositAddress);
  return view;
}

export async function listUserBep20DepositHistory(
  userId: string,
  filters?: { status?: string; search?: string; limit?: number },
  role = "user"
) {
  await withSystemContext((client) => expireOverdueDepositSessions(client));

  return withUserContext(userId, role, async (client) => {
    const conds: string[] = ["user_id = $1"];
    const params: unknown[] = [userId];

    if (filters?.status) {
      const normalized = filters.status.toUpperCase();
      if (normalized === "CONFIRMED" || normalized === "PAID") {
        conds.push(`status = 'PAID'`);
      } else if (normalized === "PENDING") {
        conds.push(`status IN ('AWAITING_PAYMENT', 'DETECTED')`);
      } else if (normalized === "EXPIRED") {
        conds.push(`status = 'EXPIRED'`);
      } else if (["AWAITING_PAYMENT", "DETECTED"].includes(normalized)) {
        params.push(normalized);
        conds.push(`status = $${params.length}`);
      }
    }

    if (filters?.search?.trim()) {
      params.push(`%${filters.search.trim()}%`);
      const idx = params.length;
      conds.push(`(deposit_address ILIKE $${idx} OR COALESCE(tx_hash, '') ILIKE $${idx})`);
    }

    params.push(Math.min(Math.max(filters?.limit ?? 100, 1), 200));

    const res = await client.query<RawSessionRow>(
      `SELECT
        id, user_id, address_index::text, derivation_path, deposit_address,
        expected_amount::text, amount_detected::text, confirmations,
        required_confirmations, status, tx_hash, from_address,
        block_number::text, expires_at, detected_at, paid_at, created_at
       FROM public.deposit_sessions
       WHERE ${conds.join(" AND ")}
       ORDER BY created_at DESC
       LIMIT $${params.length}`,
      params
    );

    return res.rows.map(mapSessionRow);
  });
}

export interface AdminBep20DepositRow {
  sessionId: string;
  userId: string;
  userName: string;
  userEmail: string;
  userRegisteredAt: string;
  addressIndex: number;
  derivationPath: string;
  depositAddress: string;
  expectedAmount: string | null;
  amountDetected: string;
  confirmations: number;
  requiredConfirmations: number;
  status: DepositSessionStatus;
  txHash: string | null;
  fromAddress: string | null;
  blockNumber: number | null;
  createdAt: string;
  expiresAt: string;
  detectedAt: string | null;
  paidAt: string | null;
  explorerTxUrl: string | null;
  explorerAddressUrl: string;
  bnbReclaimTxHash: string | null;
  bnbReclaimExplorerUrl: string | null;
  bnbReclaimedAmount: string;
  bnbReclaimedAt: string | null;
  sweep: {
    id: string;
    status: SweepRecordStatus;
    masterWallet: string;
    gasTxHash: string | null;
    gasExplorerUrl: string | null;
    gasBnbSent: string | null;
    sweepTxHash: string | null;
    sweepExplorerUrl: string | null;
    amountUsdt: string;
    retryCount: number;
    errorLog: string | null;
    sweptAt: string | null;
  } | null;
}

export async function getAdminBep20DepositSuite(filters?: {
  status?: string;
  sweepStatus?: string;
  search?: string;
  limit?: number;
}) {
  return withSystemContext(async (client) => {
    await expireOverdueDepositSessions(client);

    const summaryRes = await client.query<{
      deposited_today_usdt: string;
      total_swept_usdt: string;
      pending_sweeps_count: string;
      total_addresses_generated: string;
    }>(
      `SELECT
        COALESCE((
          SELECT SUM(amount_detected)::text
          FROM public.deposit_sessions
          WHERE status = 'PAID' AND paid_at >= date_trunc('day', NOW() AT TIME ZONE 'UTC')
        ), '0') AS deposited_today_usdt,
        COALESCE((
          SELECT SUM(amount_usdt)::text
          FROM public.sweep_records
          WHERE status = 'SWEPT_TO_MASTER'
        ), '0') AS total_swept_usdt,
        COALESCE((
          SELECT COUNT(*)::text
          FROM public.sweep_records
          WHERE status IN ('PENDING', 'GAS_FUNDED', 'FAILED')
        ), '0') AS pending_sweeps_count,
        COALESCE((
          SELECT COUNT(*)::text
          FROM public.deposit_sessions
        ), '0') AS total_addresses_generated`
    );

    const conds: string[] = ["1=1"];
    const params: unknown[] = [];

    if (filters?.status) {
      params.push(filters.status.toUpperCase());
      conds.push(`ds.status = $${params.length}`);
    }
    if (filters?.sweepStatus) {
      params.push(filters.sweepStatus.toUpperCase());
      conds.push(`sr.status = $${params.length}`);
    }
    if (filters?.search?.trim()) {
      params.push(`%${filters.search.trim()}%`);
      const idx = params.length;
      conds.push(
        `(u.email ILIKE $${idx} OR COALESCE(up.full_name, '') ILIKE $${idx} OR ds.deposit_address ILIKE $${idx} OR COALESCE(ds.tx_hash, '') ILIKE $${idx} OR COALESCE(sr.sweep_tx_hash, '') ILIKE $${idx})`
      );
    }

    params.push(Math.min(Math.max(filters?.limit ?? 150, 1), 300));

    const rowsRes = await client.query<{
      session_id: string;
      user_id: string;
      user_name: string | null;
      user_email: string;
      user_registered_at: string;
      address_index: string;
      derivation_path: string;
      deposit_address: string;
      expected_amount: string | null;
      amount_detected: string;
      confirmations: number;
      required_confirmations: number;
      status: DepositSessionStatus;
      tx_hash: string | null;
      from_address: string | null;
      block_number: string | null;
      created_at: string;
      expires_at: string;
      detected_at: string | null;
      paid_at: string | null;
      bnb_reclaim_tx_hash: string | null;
      bnb_reclaimed_amount: string;
      bnb_reclaimed_at: string | null;
      sweep_id: string | null;
      sweep_status: SweepRecordStatus | null;
      master_wallet: string | null;
      gas_tx_hash: string | null;
      gas_bnb_sent: string | null;
      sweep_tx_hash: string | null;
      sweep_amount_usdt: string | null;
      retry_count: number | null;
      error_log: string | null;
      swept_at: string | null;
    }>(
      `SELECT
        ds.id AS session_id,
        ds.user_id,
        up.full_name AS user_name,
        u.email AS user_email,
        u.created_at AS user_registered_at,
        ds.address_index::text,
        ds.derivation_path,
        ds.deposit_address,
        ds.expected_amount::text,
        ds.amount_detected::text,
        ds.confirmations,
        ds.required_confirmations,
        ds.status,
        ds.tx_hash,
        ds.from_address,
        ds.block_number::text,
        ds.created_at,
        ds.expires_at,
        ds.detected_at,
        ds.paid_at,
        ds.bnb_reclaim_tx_hash,
        COALESCE(ds.bnb_reclaimed_amount, 0)::text AS bnb_reclaimed_amount,
        ds.bnb_reclaimed_at,
        sr.id AS sweep_id,
        sr.status AS sweep_status,
        sr.master_wallet,
        sr.gas_tx_hash,
        sr.gas_bnb_sent::text,
        sr.sweep_tx_hash,
        sr.amount_usdt::text AS sweep_amount_usdt,
        sr.retry_count,
        sr.error_log,
        sr.swept_at
       FROM public.deposit_sessions ds
       JOIN public.users u ON u.id = ds.user_id
       LEFT JOIN public.user_profiles up ON up.user_id = u.id
       LEFT JOIN public.sweep_records sr ON sr.session_id = ds.id
       WHERE ${conds.join(" AND ")}
       ORDER BY ds.created_at DESC
       LIMIT $${params.length}`,
      params
    );

    const summary = summaryRes.rows[0]!;
    const rows: AdminBep20DepositRow[] = rowsRes.rows.map((r) => ({
      sessionId: r.session_id,
      userId: r.user_id,
      userName: r.user_name || r.user_email.split("@")[0] || "Member",
      userEmail: r.user_email,
      userRegisteredAt: new Date(r.user_registered_at).toISOString(),
      addressIndex: Number(r.address_index),
      derivationPath: r.derivation_path,
      depositAddress: r.deposit_address,
      expectedAmount: r.expected_amount,
      amountDetected: r.amount_detected,
      confirmations: r.confirmations,
      requiredConfirmations: r.required_confirmations,
      status: r.status,
      txHash: r.tx_hash,
      fromAddress: r.from_address,
      blockNumber: r.block_number ? Number(r.block_number) : null,
      createdAt: new Date(r.created_at).toISOString(),
      expiresAt: new Date(r.expires_at).toISOString(),
      detectedAt: r.detected_at ? new Date(r.detected_at).toISOString() : null,
      paidAt: r.paid_at ? new Date(r.paid_at).toISOString() : null,
      explorerTxUrl: r.tx_hash ? getBscScanTxUrl(r.tx_hash) : null,
      explorerAddressUrl: getBscScanAddressUrl(r.deposit_address),
      bnbReclaimTxHash: r.bnb_reclaim_tx_hash,
      bnbReclaimExplorerUrl: r.bnb_reclaim_tx_hash ? getBscScanTxUrl(r.bnb_reclaim_tx_hash) : null,
      bnbReclaimedAmount: r.bnb_reclaimed_amount || "0",
      bnbReclaimedAt: r.bnb_reclaimed_at ? new Date(r.bnb_reclaimed_at).toISOString() : null,
      sweep: r.sweep_id
        ? {
            id: r.sweep_id,
            status: r.sweep_status!,
            masterWallet: r.master_wallet!,
            gasTxHash: r.gas_tx_hash,
            gasExplorerUrl: r.gas_tx_hash ? getBscScanTxUrl(r.gas_tx_hash) : null,
            gasBnbSent: r.gas_bnb_sent,
            sweepTxHash: r.sweep_tx_hash,
            sweepExplorerUrl: r.sweep_tx_hash ? getBscScanTxUrl(r.sweep_tx_hash) : null,
            amountUsdt: r.sweep_amount_usdt || "0",
            retryCount: r.retry_count ?? 0,
            errorLog: r.error_log,
            sweptAt: r.swept_at ? new Date(r.swept_at).toISOString() : null,
          }
        : null,
    }));

    return {
      summary: {
        totalDepositedTodayUsdt: summary.deposited_today_usdt,
        totalSweptToMasterUsdt: summary.total_swept_usdt,
        pendingSweepsCount: Number(summary.pending_sweeps_count),
        totalUniqueAddressesGenerated: Number(summary.total_addresses_generated),
      },
      rows,
    };
  });
}
