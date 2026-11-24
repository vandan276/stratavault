import crypto from "node:crypto";
import type { PoolClient } from "pg";
import { withSystemContext } from "@/lib/db/pool";
import { getEnv } from "@/lib/env";
import {
  add,
  d,
  Decimal,
  formatUsdt,
  gt,
  lt,
  sub,
  toDbNumeric,
} from "@/lib/math/decimal";
import {
  getSystemLedgerAccountId,
  getUserLedgerAccountId,
  lockAndAdjustWallet,
  postLedgerTransaction,
} from "@/lib/ledger/engine";
import {
  detectTxHashNetworkHint,
  getExplorerTxUrl,
} from "@/lib/blockchain/address";
import type { OnChainTransferVerification } from "@/lib/blockchain/bep20";
import { getGatewayNetworkConfig } from "@/lib/gateway/networks";
import { assignOrGetUserDepositAddress } from "@/lib/gateway/address-manager";
import { generateDepositQrDataUrl } from "@/lib/gateway/qrcode";
import { recordAdminAction, recordAuditLog } from "@/lib/audit/logger";
import { dispatchNotification } from "@/lib/notifications/service";
import { AppError } from "@/lib/security/http";
import { distributeDepositReferralCommissions } from "@/lib/referrals/matching";

export async function recordPaymentAuditLog(
  client: PoolClient,
  input: {
    depositRequestId?: string | null;
    withdrawalRequestId?: string | null;
    actorUserId?: string | null;
    actorType: "user" | "admin" | "listener" | "processor" | "signer" | "system";
    eventType: string;
    previousStatus?: string | null;
    newStatus?: string | null;
    txHash?: string | null;
    amount?: string | null;
    details?: Record<string, unknown>;
  }
) {
  await client.query(
    `INSERT INTO public.payment_audit_logs (
      deposit_request_id, withdrawal_request_id, actor_user_id, actor_type,
      event_type, previous_status, new_status, tx_hash, amount, details
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::numeric, $10::jsonb)`,
    [
      input.depositRequestId ?? null,
      input.withdrawalRequestId ?? null,
      input.actorUserId ?? null,
      input.actorType,
      input.eventType,
      input.previousStatus ?? null,
      input.newStatus ?? null,
      input.txHash ?? null,
      input.amount ?? null,
      JSON.stringify(input.details ?? {}),
    ]
  );
}

function generatePaymentReference(network: "BEP20" | "TRC20"): string {
  const suffix = crypto.randomBytes(5).toString("hex").toUpperCase();
  return `SV-PAY-${network}-${suffix}`;
}

export async function createGatewayDepositRequest(
  userId: string,
  input: {
    network: "BEP20" | "TRC20";
    expectedAmount?: string;
    tokenSymbol?: string;
  }
) {
  if (input.network !== "BEP20") {
    throw new AppError(
      "Only USDT (BEP20 / BNB Smart Chain) is supported. TRC20 is not allowed.",
      400,
      "UNSUPPORTED_NETWORK"
    );
  }
  const tokenSymbol = input.tokenSymbol || "USDT";
  const env = getEnv();
  const expiryMinutes = env.DEPOSIT_REQUEST_EXPIRY_MINUTES;

  const created = await withSystemContext(async (client) => {
    const netCfg = await getGatewayNetworkConfig(client, input.network, tokenSymbol);
    if (!netCfg.isActive || !netCfg.token.isActive) {
      throw new AppError(
        `${input.network} ${tokenSymbol} deposits are currently disabled.`,
        403,
        "NETWORK_DISABLED"
      );
    }

    if (!input.expectedAmount || input.expectedAmount.trim() === "") {
      throw new AppError(
        `Please enter a deposit amount (minimum ${formatUsdt(netCfg.token.minDeposit)} ${tokenSymbol}).`,
        400,
        "DEPOSIT_AMOUNT_REQUIRED"
      );
    }

    const amt = d(input.expectedAmount);
    if (lt(amt, netCfg.token.minDeposit)) {
      throw new AppError(
        `Minimum ${tokenSymbol} deposit on ${input.network} is ${formatUsdt(netCfg.token.minDeposit)} ${tokenSymbol}.`,
        400,
        "BELOW_MIN_DEPOSIT"
      );
    }
    if (gt(amt, netCfg.token.maxDeposit)) {
      throw new AppError(
        `Maximum single ${tokenSymbol} deposit on ${input.network} is ${formatUsdt(netCfg.token.maxDeposit)} ${tokenSymbol}.`,
        400,
        "ABOVE_MAX_DEPOSIT"
      );
    }
    const expectedNumeric = toDbNumeric(amt, 18);

    const assignedAddr = await assignOrGetUserDepositAddress(
      client,
      userId,
      input.network,
      tokenSymbol
    );

    const paymentReference = generatePaymentReference(input.network);

    // Maintain synchronized record in legacy crypto_deposits for existing reports/FKs
    const legacyDepositRes = await client.query<{ id: string }>(
      `INSERT INTO public.crypto_deposits (
        user_id, currency, network, expected_amount, deposit_address,
        token_contract_address, required_confirmations, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'Awaiting Payment')
      RETURNING id`,
      [
        userId,
        tokenSymbol,
        input.network,
        expectedNumeric,
        assignedAddr.address,
        netCfg.token.contractAddress,
        netCfg.requiredConfirmations,
      ]
    );
    const cryptoDepositId = legacyDepositRes.rows[0]!.id;

    const reqRes = await client.query<{
      id: string;
      payment_reference: string;
      status: string;
      expires_at: string;
      created_at: string;
    }>(
      `INSERT INTO public.crypto_deposit_requests (
        payment_reference, user_id, network_code, token_symbol,
        deposit_address_id, deposit_address, token_contract,
        expected_amount, required_confirmations, status,
        expires_at, crypto_deposit_id
      ) VALUES (
        $1, $2, $3, $4,
        $5, $6, $7,
        $8, $9, 'Waiting for Payment',
        NOW() + make_interval(mins => $10), $11
      )
      RETURNING id, payment_reference, status, expires_at::text, created_at::text`,
      [
        paymentReference,
        userId,
        input.network,
        tokenSymbol,
        assignedAddr.addressId,
        assignedAddr.address,
        netCfg.token.contractAddress,
        expectedNumeric,
        netCfg.requiredConfirmations,
        expiryMinutes,
        cryptoDepositId,
      ]
    );

    const row = reqRes.rows[0]!;

    await recordPaymentAuditLog(client, {
      depositRequestId: row.id,
      actorUserId: userId,
      actorType: "user",
      eventType: "payment_request.created",
      previousStatus: "Created",
      newStatus: "Waiting for Payment",
      amount: expectedNumeric,
      details: {
        paymentReference,
        network: input.network,
        tokenSymbol,
        depositAddress: assignedAddr.address,
        addressSource: assignedAddr.addressSource,
        uniquePerUser: assignedAddr.isUniquePerUser,
      },
    });

    await recordAuditLog(client, {
      actorUserId: userId,
      actorRole: "user",
      eventType: "deposit.initiated",
      resourceType: "crypto_deposit_request",
      resourceId: row.id,
      details: {
        paymentReference,
        network: input.network,
        expectedAmount: expectedNumeric,
        addressSource: assignedAddr.addressSource,
      },
    });

    return {
      requestId: row.id,
      depositId: row.id,
      legacyDepositId: cryptoDepositId,
      paymentReference: row.payment_reference,
      network: input.network,
      currency: tokenSymbol,
      status: row.status,
      depositAddress: assignedAddr.address,
      addressSource: assignedAddr.addressSource,
      derivationPath: assignedAddr.derivationPath,
      isUniquePerUser: assignedAddr.isUniquePerUser,
      tokenContractAddress: netCfg.token.contractAddress,
      requiredConfirmations: netCfg.requiredConfirmations,
      expectedAmount: expectedNumeric,
      expiresAt: row.expires_at,
      explorerAddressUrl: `${netCfg.explorerAddressUrl.replace(/\/+$/, "")}/${assignedAddr.address}`,
      createdAt: row.created_at,
    };
  });

  const qrDataUrl = await generateDepositQrDataUrl(created.depositAddress);
  return { ...created, qrDataUrl };
}

/**
 * Transitions expired Waiting-for-Payment / Created invoices to Expired status.
 */
export async function expireStaleDepositRequests(client: PoolClient): Promise<number> {
  const expiredRes = await client.query<{ id: string; crypto_deposit_id: string | null; status: string }>(
    `UPDATE public.crypto_deposit_requests
     SET status = 'Expired'
     WHERE status IN ('Created', 'Waiting for Payment')
       AND tx_hash IS NULL
       AND expires_at < NOW()
     RETURNING id, crypto_deposit_id, 'Waiting for Payment'::text AS status`
  );

  for (const row of expiredRes.rows) {
    if (row.crypto_deposit_id) {
      await client.query(
        `UPDATE public.crypto_deposits
         SET status = 'Failed', review_notes = COALESCE(review_notes, 'Payment invoice expired without transfer.')
         WHERE id = $1 AND status IN ('Initiated', 'Awaiting Payment')`,
        [row.crypto_deposit_id]
      );
    }
    await recordPaymentAuditLog(client, {
      depositRequestId: row.id,
      actorType: "processor",
      eventType: "payment_request.expired",
      previousStatus: row.status,
      newStatus: "Expired",
      details: { reason: "Invoice validity window elapsed prior to transaction detection." },
    });
  }

  return expiredRes.rowCount ?? 0;
}

/**
 * Core Internal Payment Processor state transition for any independently verified
 * on-chain USDT transfer. Never trusts client input; validates duplicates, contract,
 * recipient, amount tolerances, expiration, and account compliance eligibility.
 */
export async function processVerifiedInboundTransfer(
  client: PoolClient,
  input: {
    requestId: string;
    txHash: string;
    source: "listener" | "user_verify" | "webhook";
    actorUserId?: string;
    enforceOwnerId?: string;
    verification: OnChainTransferVerification;
  }
) {
  const txHash = input.txHash.trim();

  const reqRes = await client.query<{
    id: string;
    payment_reference: string;
    user_id: string;
    network_code: "BEP20" | "TRC20";
    token_symbol: string;
    deposit_address: string;
    token_contract: string;
    expected_amount: string | null;
    received_amount: string | null;
    tx_hash: string | null;
    confirmations: number;
    required_confirmations: number;
    status: string;
    expires_at: string;
    ledger_transaction_id: string | null;
    crypto_deposit_id: string | null;
  }>(
    `SELECT id, payment_reference, user_id, network_code, token_symbol,
            deposit_address, token_contract, expected_amount::text, received_amount::text,
            tx_hash, confirmations, required_confirmations, status,
            expires_at::text, ledger_transaction_id, crypto_deposit_id
     FROM public.crypto_deposit_requests
     WHERE id = $1
     FOR UPDATE`,
    [input.requestId]
  );

  const reqRow = reqRes.rows[0];
  if (!reqRow) {
    throw new AppError("Deposit payment request not found.", 404, "DEPOSIT_NOT_FOUND");
  }
  if (input.enforceOwnerId && reqRow.user_id !== input.enforceOwnerId) {
    throw new AppError("Access denied.", 403, "FORBIDDEN");
  }
  if (reqRow.status === "Credited") {
    return {
      requestId: reqRow.id,
      depositId: reqRow.crypto_deposit_id ?? reqRow.id,
      status: "Credited",
      confirmations: reqRow.confirmations,
      idempotent: true,
    };
  }

  // 1. Duplicate transaction hash guard across ALL gateway & legacy deposits
  const dupReqRes = await client.query<{ id: string }>(
    `SELECT id FROM public.crypto_deposit_requests
     WHERE LOWER(tx_hash) = LOWER($1) AND id <> $2`,
    [txHash, reqRow.id]
  );
  const dupLegacyRes = await client.query<{ id: string }>(
    `SELECT id FROM public.crypto_deposits
     WHERE LOWER(tx_hash) = LOWER($1) AND id <> COALESCE($2, '00000000-0000-0000-0000-000000000000'::uuid)`,
    [txHash, reqRow.crypto_deposit_id]
  );

  if (dupReqRes.rows[0] || dupLegacyRes.rows[0]) {
    await client.query(
      `UPDATE public.crypto_deposit_requests
       SET status = 'Under Review',
           discrepancy_type = 'duplicate_tx',
           review_notes = $1
       WHERE id = $2`,
      [`Duplicate tx_hash ${txHash} already claimed by another payment record.`, reqRow.id]
    );
    if (reqRow.crypto_deposit_id) {
      await client.query(
        `UPDATE public.crypto_deposits
         SET status = 'Under Review', discrepancy_type = 'duplicate_tx', review_notes = $1
         WHERE id = $2`,
        [`Duplicate tx_hash ${txHash} already claimed.`, reqRow.crypto_deposit_id]
      );
    }
    await client.query(
      `INSERT INTO public.compliance_alerts (
        user_id, alert_type, severity, title, description, related_resource_type, related_resource_id
      ) VALUES ($1, 'withdrawal_anomaly', 'high', 'Duplicate Deposit Tx Hash Attempt', $2, 'crypto_deposit_request', $3)`,
      [reqRow.user_id, `Tx hash ${txHash} submitted for multiple deposits.`, reqRow.id]
    );
    await recordPaymentAuditLog(client, {
      depositRequestId: reqRow.id,
      actorUserId: input.actorUserId ?? reqRow.user_id,
      actorType: input.source === "listener" ? "listener" : "processor",
      eventType: "payment.duplicate_tx_flagged",
      previousStatus: reqRow.status,
      newStatus: "Under Review",
      txHash,
      details: { duplicateRequestId: dupReqRes.rows[0]?.id ?? dupLegacyRes.rows[0]?.id },
    });
    throw new AppError(
      "This transaction hash is already linked to another deposit and has been flagged for compliance review.",
      409,
      "DUPLICATE_TX_HASH"
    );
  }

  const v = input.verification;
  if (!v.found) {
    return {
      requestId: reqRow.id,
      depositId: reqRow.crypto_deposit_id ?? reqRow.id,
      status: reqRow.status,
      confirmations: 0,
      message: v.errorReason ?? "Transaction not yet visible on chain.",
    };
  }

  // 2. Contract / Destination / Execution failure -> Under Review
  if (!v.succeeded || !v.amount) {
    const discrepancy = !v.contractMatched
      ? "wrong_contract"
      : !v.destinationMatched
      ? "wrong_network"
      : "suspicious";

    await client.query(
      `UPDATE public.crypto_deposit_requests
       SET tx_hash = $1,
           block_number = $2,
           block_hash = $3,
           status = 'Under Review',
           discrepancy_type = $4,
           confirmations = $5,
           review_notes = $6
       WHERE id = $7`,
      [
        txHash,
        v.blockNumber,
        v.blockHash ?? null,
        discrepancy,
        v.confirmations,
        v.errorReason ?? "On-chain verification mismatch",
        reqRow.id,
      ]
    );
    if (reqRow.crypto_deposit_id) {
      await client.query(
        `UPDATE public.crypto_deposits
         SET tx_hash = $1, status = 'Under Review', discrepancy_type = $2, confirmations = $3, review_notes = $4
         WHERE id = $5`,
        [
          txHash,
          discrepancy,
          v.confirmations,
          v.errorReason ?? "On-chain verification mismatch",
          reqRow.crypto_deposit_id,
        ]
      );
    }

    await client.query(
      `INSERT INTO public.compliance_alerts (
        user_id, alert_type, severity, title, description, related_resource_type, related_resource_id
      ) VALUES ($1, 'wrong_network_deposit', 'high', 'Deposit Verification Mismatch', $2, 'crypto_deposit_request', $3)`,
      [reqRow.user_id, v.errorReason ?? "On-chain verification failed.", reqRow.id]
    );

    await recordPaymentAuditLog(client, {
      depositRequestId: reqRow.id,
      actorUserId: input.actorUserId ?? reqRow.user_id,
      actorType: input.source === "listener" ? "listener" : "processor",
      eventType: "payment.verification_mismatch",
      previousStatus: reqRow.status,
      newStatus: "Under Review",
      txHash,
      details: { discrepancy, errorReason: v.errorReason },
    });

    return {
      requestId: reqRow.id,
      depositId: reqRow.crypto_deposit_id ?? reqRow.id,
      status: "Under Review",
      confirmations: v.confirmations,
      discrepancyType: discrepancy,
      errorReason: v.errorReason,
    };
  }

  // 3. Upsert verified on-chain transaction in both crypto_transactions & blockchain_transactions
  const txStatus =
    v.confirmations >= reqRow.required_confirmations
      ? "confirmed"
      : v.confirmations > 0
      ? "confirming"
      : "detected";

  await client.query(
    `INSERT INTO public.crypto_transactions (
      network_code, token_symbol, direction, tx_hash, log_index,
      block_number, block_hash, block_timestamp, from_address, to_address,
      token_contract, amount, raw_amount_base_units, confirmations,
      verified_on_chain, status, deposit_request_id, raw_payload
    ) VALUES (
      $1, $2, 'inbound', $3, $4,
      $5, $6, $7, $8, $9,
      $10, $11, $12, $13,
      TRUE, $14, $15, $16::jsonb
    )
    ON CONFLICT (network_code, tx_hash, log_index) DO UPDATE
    SET block_number = EXCLUDED.block_number,
        block_hash = EXCLUDED.block_hash,
        block_timestamp = COALESCE(EXCLUDED.block_timestamp, public.crypto_transactions.block_timestamp),
        confirmations = EXCLUDED.confirmations,
        status = EXCLUDED.status,
        verified_on_chain = TRUE,
        deposit_request_id = EXCLUDED.deposit_request_id,
        raw_payload = EXCLUDED.raw_payload`,
    [
      reqRow.network_code,
      reqRow.token_symbol,
      txHash,
      v.logIndex ?? 0,
      v.blockNumber,
      v.blockHash ?? null,
      v.blockTimestamp,
      v.fromAddress ?? "unknown",
      v.toAddress ?? reqRow.deposit_address,
      v.contractAddress ?? reqRow.token_contract,
      toDbNumeric(v.amount, 18),
      v.rawAmountBaseUnits ?? null,
      v.confirmations,
      txStatus,
      reqRow.id,
      JSON.stringify(v.rawPayload),
    ]
  );

  if (reqRow.crypto_deposit_id) {
    await client.query(
      `INSERT INTO public.blockchain_transactions (
        network, direction, tx_hash, block_number, block_timestamp,
        from_address, to_address, token_contract, asset_symbol,
        amount, confirmations, verified_on_chain, verification_payload, deposit_id
      ) VALUES ($1, 'inbound', $2, $3, $4, $5, $6, $7, 'USDT', $8, $9, TRUE, $10::jsonb, $11)
      ON CONFLICT (network, tx_hash) DO UPDATE
      SET confirmations = EXCLUDED.confirmations,
          verified_on_chain = TRUE,
          verification_payload = EXCLUDED.verification_payload,
          deposit_id = EXCLUDED.deposit_id`,
      [
        reqRow.network_code,
        txHash,
        v.blockNumber,
        v.blockTimestamp,
        v.fromAddress ?? "unknown",
        v.toAddress ?? reqRow.deposit_address,
        v.contractAddress ?? reqRow.token_contract,
        toDbNumeric(v.amount, 18),
        v.confirmations,
        JSON.stringify(v.rawPayload),
        reqRow.crypto_deposit_id,
      ]
    );
  }

  // 4. Late transfer on expired invoice -> Under Review for admin reconciliation
  if (reqRow.status === "Expired") {
    await client.query(
      `UPDATE public.crypto_deposit_requests
       SET tx_hash = $1,
           from_address = $2,
           block_number = $3,
           block_hash = $4,
           received_amount = $5,
           confirmations = $6,
           discrepancy_type = 'expired_payment',
           status = 'Under Review',
           detected_at = COALESCE(detected_at, NOW()),
           review_notes = 'Transfer detected after invoice expiration window. Compliance review required.'
       WHERE id = $7`,
      [
        txHash,
        v.fromAddress,
        v.blockNumber,
        v.blockHash ?? null,
        toDbNumeric(v.amount, 18),
        v.confirmations,
        reqRow.id,
      ]
    );
    await recordPaymentAuditLog(client, {
      depositRequestId: reqRow.id,
      actorType: "processor",
      eventType: "payment.expired_late_arrival",
      previousStatus: "Expired",
      newStatus: "Under Review",
      txHash,
      amount: toDbNumeric(v.amount, 18),
    });
    return {
      requestId: reqRow.id,
      depositId: reqRow.crypto_deposit_id ?? reqRow.id,
      status: "Under Review",
      discrepancyType: "expired_payment",
      receivedAmount: v.amount.toString(),
      confirmations: v.confirmations,
    };
  }

  // 5. Underpayment / Overpayment discrepancy check
  const netCfg = await getGatewayNetworkConfig(client, reqRow.network_code, reqRow.token_symbol);
  const tolerance = d(netCfg.token.underpaymentTolerance || "0.50");
  let discrepancyType: "none" | "underpayment" | "overpayment" = "none";

  if (reqRow.expected_amount) {
    const expected = d(reqRow.expected_amount);
    if (lt(v.amount, sub(expected, tolerance))) {
      discrepancyType = "underpayment";
    } else if (gt(v.amount, add(expected, tolerance))) {
      discrepancyType = "overpayment";
    }
  }

  if (discrepancyType !== "none") {
    const note = `Expected ${reqRow.expected_amount} USDT, verified on-chain ${v.amount.toString()} USDT.`;
    await client.query(
      `UPDATE public.crypto_deposit_requests
       SET tx_hash = $1,
           from_address = $2,
           block_number = $3,
           block_hash = $4,
           received_amount = $5,
           confirmations = $6,
           discrepancy_type = $7,
           status = 'Under Review',
           detected_at = COALESCE(detected_at, NOW()),
           review_notes = $8
       WHERE id = $9`,
      [
        txHash,
        v.fromAddress,
        v.blockNumber,
        v.blockHash ?? null,
        toDbNumeric(v.amount, 18),
        v.confirmations,
        discrepancyType,
        note,
        reqRow.id,
      ]
    );
    if (reqRow.crypto_deposit_id) {
      await client.query(
        `UPDATE public.crypto_deposits
         SET tx_hash = $1, from_address = $2, received_amount = $3, confirmations = $4,
             discrepancy_type = $5, status = 'Under Review',
             detected_at = COALESCE(detected_at, NOW()), review_notes = $6
         WHERE id = $7`,
        [
          txHash,
          v.fromAddress,
          toDbNumeric(v.amount, 18),
          v.confirmations,
          discrepancyType,
          note,
          reqRow.crypto_deposit_id,
        ]
      );
    }

    await client.query(
      `INSERT INTO public.compliance_alerts (
        user_id, alert_type, severity, title, description, related_resource_type, related_resource_id
      ) VALUES ($1, 'underpayment_discrepancy', 'medium', $2, $3, 'crypto_deposit_request', $4)`,
      [
        reqRow.user_id,
        `Deposit ${discrepancyType} detected`,
        `Expected ${reqRow.expected_amount} USDT, received ${v.amount.toString()} USDT on ${reqRow.network_code} (${txHash}).`,
        reqRow.id,
      ]
    );

    await recordPaymentAuditLog(client, {
      depositRequestId: reqRow.id,
      actorType: "processor",
      eventType: `payment.${discrepancyType}`,
      previousStatus: reqRow.status,
      newStatus: "Under Review",
      txHash,
      amount: toDbNumeric(v.amount, 18),
      details: { expectedAmount: reqRow.expected_amount, receivedAmount: v.amount.toString() },
    });

    return {
      requestId: reqRow.id,
      depositId: reqRow.crypto_deposit_id ?? reqRow.id,
      status: "Under Review",
      discrepancyType,
      receivedAmount: v.amount.toString(),
      confirmations: v.confirmations,
    };
  }

  // 6. Confirmation progress & double-entry ledger accounting
  const reachedThreshold = v.confirmations >= reqRow.required_confirmations;
  const clearingAcc = await getSystemLedgerAccountId(client, "platform_external_clearing");
  const userPendingAcc = await getUserLedgerAccountId(client, reqRow.user_id, "user_pending");
  const userAvailAcc = await getUserLedgerAccountId(client, reqRow.user_id, "user_available");
  const treasuryAcc = await getSystemLedgerAccountId(
    client,
    reqRow.network_code === "BEP20" ? "platform_treasury_bep20" : "platform_treasury_trc20"
  );

  if (!reachedThreshold) {
    const intermediateStatus = v.confirmations > 0 ? "Confirming" : "Detected";

    if (!reqRow.ledger_transaction_id) {
      const pendingTx = await postLedgerTransaction(client, {
        referenceId: `DEP_PENDING:${reqRow.crypto_deposit_id ?? reqRow.id}`,
        userId: reqRow.user_id,
        transactionType: "deposit_pending",
        amount: v.amount,
        description: `USDT ${reqRow.network_code} deposit detected (${txHash}), awaiting ${reqRow.required_confirmations} confirmations`,
        metadata: {
          depositRequestId: reqRow.id,
          depositId: reqRow.crypto_deposit_id ?? reqRow.id,
          txHash,
          network: reqRow.network_code,
        },
        legs: [
          { accountId: clearingAcc, entryType: "DEBIT", amount: v.amount },
          { accountId: userPendingAcc, userId: reqRow.user_id, entryType: "CREDIT", amount: v.amount },
        ],
      });

      if (!pendingTx.idempotentHit) {
        await lockAndAdjustWallet(client, reqRow.user_id, "USDT", {
          pendingDelta: v.amount,
        });
      }

      await client.query(
        `UPDATE public.crypto_deposit_requests
         SET tx_hash = $1,
             from_address = $2,
             block_number = $3,
             block_hash = $4,
             received_amount = $5,
             confirmations = $6,
             status = $7,
             reorg_detected = FALSE,
             detected_at = COALESCE(detected_at, NOW()),
             ledger_transaction_id = $8
         WHERE id = $9`,
        [
          txHash,
          v.fromAddress,
          v.blockNumber,
          v.blockHash ?? null,
          toDbNumeric(v.amount, 18),
          v.confirmations,
          intermediateStatus,
          pendingTx.transactionId,
          reqRow.id,
        ]
      );

      if (reqRow.crypto_deposit_id) {
        await client.query(
          `UPDATE public.crypto_deposits
           SET tx_hash = $1, from_address = $2, received_amount = $3, confirmations = $4,
               status = $5, detected_at = COALESCE(detected_at, NOW()), ledger_transaction_id = $6
           WHERE id = $7`,
          [
            txHash,
            v.fromAddress,
            toDbNumeric(v.amount, 18),
            v.confirmations,
            intermediateStatus,
            pendingTx.transactionId,
            reqRow.crypto_deposit_id,
          ]
        );
      }

      await recordPaymentAuditLog(client, {
        depositRequestId: reqRow.id,
        actorType: input.source === "listener" ? "listener" : "processor",
        eventType: "payment.detected",
        previousStatus: reqRow.status,
        newStatus: intermediateStatus,
        txHash,
        amount: toDbNumeric(v.amount, 18),
        details: { confirmations: v.confirmations, required: reqRow.required_confirmations },
      });

      await dispatchNotification(client, {
        userId: reqRow.user_id,
        templateCode: "deposit_detected",
        category: "deposit",
        variables: {
          network: reqRow.network_code,
          amount: v.amount.toFixed(2),
          txHash,
        },
        fallbackTitle: `USDT Deposit Detected (${reqRow.network_code})`,
        fallbackMessage: `${v.amount.toString()} USDT detected (${v.confirmations}/${reqRow.required_confirmations} confirmations).`,
      });
    } else {
      await client.query(
        `UPDATE public.crypto_deposit_requests
         SET confirmations = $1, status = $2, reorg_detected = FALSE
         WHERE id = $3`,
        [v.confirmations, intermediateStatus, reqRow.id]
      );
      if (reqRow.crypto_deposit_id) {
        await client.query(
          `UPDATE public.crypto_deposits
           SET confirmations = $1, status = $2
           WHERE id = $3`,
          [v.confirmations, intermediateStatus, reqRow.crypto_deposit_id]
        );
      }
    }

    return {
      requestId: reqRow.id,
      depositId: reqRow.crypto_deposit_id ?? reqRow.id,
      status: intermediateStatus,
      confirmations: v.confirmations,
      requiredConfirmations: reqRow.required_confirmations,
      receivedAmount: v.amount.toString(),
    };
  }

  // 7. Reached required confirmations — enforce account & compliance eligibility before crediting!
  const complianceRes = await client.query<{
    user_status: string;
    jurisdiction_status: string;
  }>(
    `SELECT u.status AS user_status,
            p.jurisdiction_status
     FROM public.users u
     JOIN public.user_profiles p ON p.user_id = u.id
     WHERE u.id = $1`,
    [reqRow.user_id]
  );

  const comp = complianceRes.rows[0];
  const isSuspendedOrClosed =
    !comp ||
    comp.user_status === "suspended" ||
    comp.user_status === "locked" ||
    comp.user_status === "closed";
  const accountBlocked = isSuspendedOrClosed || comp.jurisdiction_status !== "allowed";

  if (accountBlocked) {
    const reason = isSuspendedOrClosed
      ? `Account status is '${comp?.user_status ?? "unknown"}'`
      : `Jurisdiction policy is '${comp.jurisdiction_status}'`;

    await client.query(
      `UPDATE public.crypto_deposit_requests
       SET tx_hash = $1,
           from_address = $2,
           block_number = $3,
           block_hash = $4,
           received_amount = $5,
           confirmations = $6,
           status = 'Under Review',
           discrepancy_type = 'compliance_hold',
           confirmed_at = COALESCE(confirmed_at, NOW()),
           review_notes = $7
       WHERE id = $8`,
      [
        txHash,
        v.fromAddress,
        v.blockNumber,
        v.blockHash ?? null,
        toDbNumeric(v.amount, 18),
        v.confirmations,
        reason,
        reqRow.id,
      ]
    );
    if (reqRow.crypto_deposit_id) {
      await client.query(
        `UPDATE public.crypto_deposits
         SET tx_hash = $1, from_address = $2, received_amount = $3, confirmations = $4,
             status = 'Under Review', discrepancy_type = 'suspicious', confirmed_at = COALESCE(confirmed_at, NOW()), review_notes = $5
         WHERE id = $6`,
        [
          txHash,
          v.fromAddress,
          toDbNumeric(v.amount, 18),
          v.confirmations,
          reason,
          reqRow.crypto_deposit_id,
        ]
      );
    }

    await client.query(
      `INSERT INTO public.compliance_alerts (
        user_id, alert_type, severity, title, description, related_resource_type, related_resource_id
      ) VALUES ($1, 'restricted_jurisdiction', 'high', 'Confirmed Deposit Held Pending Compliance', $2, 'crypto_deposit_request', $3)`,
      [reqRow.user_id, reason, reqRow.id]
    );

    await recordPaymentAuditLog(client, {
      depositRequestId: reqRow.id,
      actorType: "processor",
      eventType: "payment.compliance_hold",
      previousStatus: reqRow.status,
      newStatus: "Under Review",
      txHash,
      amount: toDbNumeric(v.amount, 18),
      details: { reason },
    });

    return {
      requestId: reqRow.id,
      depositId: reqRow.crypto_deposit_id ?? reqRow.id,
      status: "Under Review",
      discrepancyType: "compliance_hold",
      receivedAmount: v.amount.toString(),
      confirmations: v.confirmations,
    };
  }

  // Record explicit Confirmed transition before posting Credited ledger settlement
  await client.query(
    `UPDATE public.crypto_deposit_requests
     SET status = 'Confirmed',
         confirmations = $1,
         confirmed_at = COALESCE(confirmed_at, NOW())
     WHERE id = $2`,
    [v.confirmations, reqRow.id]
  );

  // 8. Atomic Double-Entry Ledger Posting & Wallet Adjustment (Confirmed -> Credited)
  const hadPendingTx = Boolean(reqRow.ledger_transaction_id);
  const creditLegs = hadPendingTx
    ? [
        { accountId: treasuryAcc, entryType: "DEBIT" as const, amount: v.amount },
        { accountId: clearingAcc, entryType: "CREDIT" as const, amount: v.amount },
        { accountId: userPendingAcc, userId: reqRow.user_id, entryType: "DEBIT" as const, amount: v.amount },
        { accountId: userAvailAcc, userId: reqRow.user_id, entryType: "CREDIT" as const, amount: v.amount },
      ]
    : [
        { accountId: treasuryAcc, entryType: "DEBIT" as const, amount: v.amount },
        { accountId: userAvailAcc, userId: reqRow.user_id, entryType: "CREDIT" as const, amount: v.amount },
      ];

  const creditTx = await postLedgerTransaction(client, {
    referenceId: `DEP_CREDIT:${reqRow.crypto_deposit_id ?? reqRow.id}`,
    userId: reqRow.user_id,
    transactionType: "deposit_credited",
    amount: v.amount,
    description: `Confirmed ${reqRow.network_code} USDT deposit credited (${txHash})`,
    metadata: {
      depositRequestId: reqRow.id,
      paymentReference: reqRow.payment_reference,
      depositId: reqRow.crypto_deposit_id ?? reqRow.id,
      txHash,
      network: reqRow.network_code,
      confirmations: v.confirmations,
    },
    legs: creditLegs,
  });

  if (!creditTx.idempotentHit) {
    await lockAndAdjustWallet(client, reqRow.user_id, "USDT", {
      pendingDelta: hadPendingTx ? v.amount.negated() : new Decimal(0),
      availableDelta: v.amount,
    });
  }

  await client.query(
    `UPDATE public.crypto_deposit_requests
     SET tx_hash = $1,
         from_address = $2,
         block_number = $3,
         block_hash = $4,
         received_amount = $5,
         confirmations = $6,
         status = 'Credited',
         reorg_detected = FALSE,
         detected_at = COALESCE(detected_at, NOW()),
         confirmed_at = COALESCE(confirmed_at, NOW()),
         credited_at = NOW(),
         ledger_transaction_id = $7
     WHERE id = $8`,
    [
      txHash,
      v.fromAddress,
      v.blockNumber,
      v.blockHash ?? null,
      toDbNumeric(v.amount, 18),
      v.confirmations,
      creditTx.transactionId,
      reqRow.id,
    ]
  );

  await client.query("SAVEPOINT sp_deposit_ref_comm");
  try {
    await distributeDepositReferralCommissions(client, {
      depositorUserId: reqRow.user_id,
      depositReferenceId: `DEP_COMM:${reqRow.crypto_deposit_id ?? reqRow.id}`,
      depositAmount: v.amount.toString(),
      depositSourceLabel: `${reqRow.network_code} gateway deposit (${txHash.slice(0, 12)}...)`,
      actorUserId: reqRow.user_id,
    });
    await client.query("RELEASE SAVEPOINT sp_deposit_ref_comm");
  } catch (refErr) {
    await client.query("ROLLBACK TO SAVEPOINT sp_deposit_ref_comm");
    console.error("[gateway] Non-fatal referral commission error:", refErr);
  }

  if (reqRow.crypto_deposit_id) {
    await client.query(
      `UPDATE public.crypto_deposits
       SET tx_hash = $1, from_address = $2, received_amount = $3, confirmations = $4,
           status = 'Credited', detected_at = COALESCE(detected_at, NOW()),
           confirmed_at = COALESCE(confirmed_at, NOW()), credited_at = NOW(),
           ledger_transaction_id = $5
       WHERE id = $6`,
      [
        txHash,
        v.fromAddress,
        toDbNumeric(v.amount, 18),
        v.confirmations,
        creditTx.transactionId,
        reqRow.crypto_deposit_id,
      ]
    );
  }

  await dispatchNotification(client, {
    userId: reqRow.user_id,
    templateCode: "deposit_confirmed",
    category: "deposit",
    variables: {
      network: reqRow.network_code,
      amount: v.amount.toFixed(2),
    },
    fallbackTitle: "USDT Deposit Confirmed & Credited",
    fallbackMessage: `Your ${v.amount.toString()} USDT deposit on ${reqRow.network_code} has been credited.`,
  });

  await recordPaymentAuditLog(client, {
    depositRequestId: reqRow.id,
    actorUserId: input.actorUserId ?? reqRow.user_id,
    actorType: input.source === "listener" ? "listener" : "processor",
    eventType: "payment.credited",
    previousStatus: "Confirmed",
    newStatus: "Credited",
    txHash,
    amount: toDbNumeric(v.amount, 18),
    details: {
      confirmations: v.confirmations,
      ledgerTransactionId: creditTx.transactionId,
      explorerUrl: getExplorerTxUrl(reqRow.network_code, txHash, netCfg.explorerTxUrl, netCfg.isTestnet),
    },
  });

  await recordAuditLog(client, {
    actorUserId: input.actorUserId ?? reqRow.user_id,
    actorRole: "system",
    eventType: "deposit.credited",
    resourceType: "crypto_deposit_request",
    resourceId: reqRow.id,
    details: {
      network: reqRow.network_code,
      txHash,
      amount: v.amount.toString(),
      confirmations: v.confirmations,
      ledgerTransactionId: creditTx.transactionId,
    },
  });

  return {
    requestId: reqRow.id,
    depositId: reqRow.crypto_deposit_id ?? reqRow.id,
    status: "Credited",
    confirmations: v.confirmations,
    receivedAmount: v.amount.toString(),
    ledgerTransactionId: creditTx.transactionId,
  };
}

/**
 * Handles blockchain reorganizations cleanly for non-credited transactions above rollback block.
 */
export async function handleChainReorg(
  client: PoolClient,
  networkCode: "BEP20" | "TRC20",
  rollbackToBlock: number,
  details: Record<string, unknown>
) {
  await client.query(
    `UPDATE public.crypto_transactions
     SET status = 'reorged'
     WHERE network_code = $1
       AND block_number > $2
       AND status IN ('detected', 'confirming', 'confirmed')`,
    [networkCode, rollbackToBlock]
  );

  const affected = await client.query<{ id: string; crypto_deposit_id: string | null; status: string }>(
    `UPDATE public.crypto_deposit_requests
     SET status = 'Confirming',
         confirmations = 0,
         reorg_detected = TRUE
     WHERE network_code = $1
       AND block_number > $2
       AND status IN ('Detected', 'Confirming', 'Confirmed')
     RETURNING id, crypto_deposit_id, status`,
    [networkCode, rollbackToBlock]
  );

  for (const row of affected.rows) {
    if (row.crypto_deposit_id) {
      await client.query(
        `UPDATE public.crypto_deposits SET status = 'Confirming', confirmations = 0 WHERE id = $1`,
        [row.crypto_deposit_id]
      );
    }
    await recordPaymentAuditLog(client, {
      depositRequestId: row.id,
      actorType: "listener",
      eventType: "payment.reorg_reset",
      previousStatus: row.status,
      newStatus: "Confirming",
      details: { networkCode, rollbackToBlock },
    });
  }

  await client.query(
    `UPDATE public.crypto_block_checkpoints
     SET reorg_rollback_count = reorg_rollback_count + 1
     WHERE network_code = $1`,
    [networkCode]
  );

  await client.query(
    `INSERT INTO public.crypto_network_logs (
      network_code, log_type, severity, block_number, message, details
    ) VALUES ($1, 'reorg', 'warn', $2, $3, $4::jsonb)`,
    [
      networkCode,
      rollbackToBlock,
      `Chain reorganization detected on ${networkCode}. Rolled scanner cursor back to block #${rollbackToBlock}.`,
      JSON.stringify({ ...details, affectedRequests: affected.rowCount ?? 0 }),
    ]
  );
}

/**
 * Resolves a held Under Review deposit request via admin compliance action.
 */
export async function adminResolveGatewayDepositReview(input: {
  requestId: string;
  adminUserId: string;
  decision: "credit_verified_amount" | "mark_failed";
  notes: string;
}) {
  return withSystemContext(async (client) => {
    // Support resolving by either crypto_deposit_requests.id OR legacy crypto_deposits.id
    const reqRes = await client.query<{
      id: string;
      user_id: string;
      network_code: "BEP20" | "TRC20";
      received_amount: string | null;
      tx_hash: string | null;
      status: string;
      crypto_deposit_id: string | null;
    }>(
      `SELECT id, user_id, network_code, received_amount::text, tx_hash, status, crypto_deposit_id
       FROM public.crypto_deposit_requests
       WHERE id = $1 OR crypto_deposit_id = $1
       FOR UPDATE`,
      [input.requestId]
    );

    const row = reqRes.rows[0];
    if (!row) {
      throw new AppError("Deposit request not found.", 404, "DEPOSIT_NOT_FOUND");
    }
    if (row.status !== "Under Review") {
      throw new AppError("Deposit request is not in Under Review state.", 400, "INVALID_STATE");
    }

    if (input.decision === "mark_failed") {
      await client.query(
        `UPDATE public.crypto_deposit_requests
         SET status = 'Failed', review_notes = $1, reviewed_by = $2, reviewed_at = NOW()
         WHERE id = $3`,
        [input.notes, input.adminUserId, row.id]
      );
      if (row.crypto_deposit_id) {
        await client.query(
          `UPDATE public.crypto_deposits
           SET status = 'Failed', review_notes = $1, reviewed_by = $2, reviewed_at = NOW()
           WHERE id = $3`,
          [input.notes, input.adminUserId, row.crypto_deposit_id]
        );
      }

      await recordPaymentAuditLog(client, {
        depositRequestId: row.id,
        actorUserId: input.adminUserId,
        actorType: "admin",
        eventType: "payment.admin_marked_failed",
        previousStatus: "Under Review",
        newStatus: "Failed",
        txHash: row.tx_hash,
        details: { notes: input.notes },
      });

      await recordAdminAction(client, {
        adminUserId: input.adminUserId,
        actionType: "deposit_marked_failed",
        targetType: "crypto_deposit_request",
        targetId: row.id,
        reason: input.notes,
      });
      return { requestId: row.id, depositId: row.crypto_deposit_id ?? row.id, status: "Failed" };
    }

    if (!row.received_amount || !gt(row.received_amount, 0)) {
      throw new AppError(
        "Cannot credit a deposit without a positive on-chain verified received_amount.",
        400,
        "NO_VERIFIED_AMOUNT"
      );
    }

    const amount = d(row.received_amount);
    const userAvailAcc = await getUserLedgerAccountId(client, row.user_id, "user_available");
    const treasuryAcc = await getSystemLedgerAccountId(
      client,
      row.network_code === "BEP20" ? "platform_treasury_bep20" : "platform_treasury_trc20"
    );

    const creditTx = await postLedgerTransaction(client, {
      referenceId: `DEP_ADMIN_CREDIT:${row.crypto_deposit_id ?? row.id}`,
      userId: row.user_id,
      transactionType: "deposit_credited",
      amount,
      description: `Compliance-reviewed ${row.network_code} USDT deposit credited (${row.tx_hash ?? row.id})`,
      createdBy: input.adminUserId,
      legs: [
        { accountId: treasuryAcc, entryType: "DEBIT", amount },
        { accountId: userAvailAcc, userId: row.user_id, entryType: "CREDIT", amount },
      ],
    });

    if (!creditTx.idempotentHit) {
      await lockAndAdjustWallet(client, row.user_id, "USDT", { availableDelta: amount });
    }

    await client.query(
      `UPDATE public.crypto_deposit_requests
       SET status = 'Credited',
           review_notes = $1,
           reviewed_by = $2,
           reviewed_at = NOW(),
           confirmed_at = COALESCE(confirmed_at, NOW()),
           credited_at = NOW(),
           ledger_transaction_id = $3
       WHERE id = $4`,
      [input.notes, input.adminUserId, creditTx.transactionId, row.id]
    );

    if (row.crypto_deposit_id) {
      await client.query(
        `UPDATE public.crypto_deposits
         SET status = 'Credited',
             review_notes = $1,
             reviewed_by = $2,
             reviewed_at = NOW(),
             confirmed_at = COALESCE(confirmed_at, NOW()),
             credited_at = NOW(),
             ledger_transaction_id = $3
         WHERE id = $4`,
        [input.notes, input.adminUserId, creditTx.transactionId, row.crypto_deposit_id]
      );
    }

    await recordPaymentAuditLog(client, {
      depositRequestId: row.id,
      actorUserId: input.adminUserId,
      actorType: "admin",
      eventType: "payment.admin_credited",
      previousStatus: "Under Review",
      newStatus: "Credited",
      txHash: row.tx_hash,
      amount: toDbNumeric(amount, 18),
      details: { notes: input.notes, ledgerTransactionId: creditTx.transactionId },
    });

    await recordAdminAction(client, {
      adminUserId: input.adminUserId,
      actionType: "deposit_review_credited",
      targetType: "crypto_deposit_request",
      targetId: row.id,
      reason: input.notes,
      newState: { creditedAmount: amount.toString() },
    });

    await client.query("SAVEPOINT sp_deposit_ref_comm");
    try {
      await distributeDepositReferralCommissions(client, {
        depositorUserId: row.user_id,
        depositReferenceId: `DEP_COMM:${row.crypto_deposit_id ?? row.id}`,
        depositAmount: amount.toString(),
        depositSourceLabel: `Admin-approved ${row.network_code} deposit`,
        actorUserId: input.adminUserId,
      });
      await client.query("RELEASE SAVEPOINT sp_deposit_ref_comm");
    } catch (refErr) {
      await client.query("ROLLBACK TO SAVEPOINT sp_deposit_ref_comm");
      console.error("[gateway] Non-fatal admin-credit referral commission error:", refErr);
    }

    return {
      requestId: row.id,
      depositId: row.crypto_deposit_id ?? row.id,
      status: "Credited",
      creditedAmount: amount.toString(),
    };
  });
}

export function isValidTxHashForNetwork(
  network: "BEP20" | "TRC20",
  txHash: string
): { valid: boolean; detectedHint: "BEP20" | "TRC20" | "UNKNOWN" } {
  const hint = detectTxHashNetworkHint(txHash);
  return { valid: hint === network || hint === "UNKNOWN", detectedHint: hint };
}
