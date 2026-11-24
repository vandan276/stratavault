import type { PoolClient } from "pg";
import { withSystemContext } from "@/lib/db/pool";
import { getEnv } from "@/lib/env";
import {
  add,
  d,
  Decimal,
  gt,
  gte,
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
import { detectTxHashNetworkHint } from "@/lib/blockchain/address";
import {
  verifyOnChainUsdtDeposit,
  type BlockchainAdaptersOverride,
} from "@/lib/blockchain/verifier";
import { recordAdminAction, recordAuditLog } from "@/lib/audit/logger";
import { dispatchNotification } from "@/lib/notifications/service";
import { AppError } from "@/lib/security/http";
import {
  adminResolveGatewayDepositReview,
  createGatewayDepositRequest,
} from "@/lib/gateway/processor";
import {
  runGatewaySyncCycle,
  verifyAndProgressGatewayDeposit,
} from "@/lib/gateway/listener";
import { distributeDepositReferralCommissions } from "@/lib/referrals/matching";

export async function getConfiguredDepositNetworkInfo(
  client: PoolClient,
  network: "BEP20" | "TRC20"
) {
  const env = getEnv();
  const settingRes = await client.query<{
    setting_value: Record<
      string,
      {
        enabled?: boolean;
        contract?: string;
        requiredConfirmations?: number;
        depositAddress?: string;
      }
    >;
  }>(`SELECT setting_value FROM public.platform_settings WHERE setting_key = 'networks.usdt'`);

  const netCfg = settingRes.rows[0]?.setting_value?.[network] ?? {};
  const envDepositAddr =
    network === "BEP20"
      ? env.TREASURY_DEPOSIT_ADDRESS_BEP20
      : env.TREASURY_DEPOSIT_ADDRESS_TRC20;
  const depositAddress = (netCfg.depositAddress || envDepositAddr || "").trim();

  const contractAddress =
    netCfg.contract ||
    (network === "BEP20" ? env.USDT_BEP20_CONTRACT : env.USDT_TRC20_CONTRACT);
  const requiredConfirmations =
    netCfg.requiredConfirmations ??
    (network === "BEP20"
      ? env.BSC_REQUIRED_CONFIRMATIONS
      : env.TRON_REQUIRED_CONFIRMATIONS);

  return {
    enabled: netCfg.enabled !== false,
    depositAddress,
    depositAddressConfigured: depositAddress.length > 0,
    contractAddress,
    requiredConfirmations,
  };
}

export async function initiateUsdtDeposit(
  userId: string,
  input: {
    network: "BEP20" | "TRC20";
    expectedAmount?: string;
  }
) {
  return createGatewayDepositRequest(userId, input);
}

/**
 * Attaches an observed blockchain transaction hash and triggers independent
 * on-chain verification. Never trusts client-provided amounts or confirmation counts.
 */
export async function verifyAndProgressDeposit(
  input: {
    depositId: string;
    txHash: string;
    actorUserId?: string;
    enforceOwnerId?: string;
  },
  adapters?: BlockchainAdaptersOverride
) {
  const hasGatewayReq = await withSystemContext(async (client) => {
    const r = await client.query<{ id: string }>(
      `SELECT id FROM public.crypto_deposit_requests
       WHERE id = $1 OR crypto_deposit_id = $1 LIMIT 1`,
      [input.depositId]
    );
    return Boolean(r.rows[0]);
  });

  if (hasGatewayReq) {
    return verifyAndProgressGatewayDeposit(input, adapters);
  }

  const txHash = input.txHash.trim();

  const outcome = await withSystemContext(async (client) => {
    const depRes = await client.query<{
      id: string;
      user_id: string;
      currency: string;
      network: "BEP20" | "TRC20";
      expected_amount: string | null;
      received_amount: string | null;
      deposit_address: string;
      token_contract_address: string;
      tx_hash: string | null;
      confirmations: number;
      required_confirmations: number;
      status: string;
      ledger_transaction_id: string | null;
    }>(
      `SELECT id, user_id, currency, network, expected_amount::text, received_amount::text,
              deposit_address, token_contract_address, tx_hash, confirmations,
              required_confirmations, status, ledger_transaction_id
       FROM public.crypto_deposits
       WHERE id = $1
       FOR UPDATE`,
      [input.depositId]
    );

    const dep = depRes.rows[0];
    if (!dep) {
      return { ok: false as const, error: new AppError("Deposit record not found.", 404, "DEPOSIT_NOT_FOUND") };
    }
    if (input.enforceOwnerId && dep.user_id !== input.enforceOwnerId) {
      return { ok: false as const, error: new AppError("Access denied.", 403, "FORBIDDEN") };
    }
    if (dep.status === "Credited") {
      return {
        ok: true as const,
        data: { depositId: dep.id, status: "Credited", confirmations: dep.confirmations, idempotent: true },
      };
    }

    // 1. Duplicate transaction hash protection across ALL deposits
    const dupRes = await client.query<{ id: string; user_id: string }>(
      `SELECT id, user_id FROM public.crypto_deposits
       WHERE LOWER(tx_hash) = LOWER($1) AND id <> $2`,
      [txHash, dep.id]
    );
    if (dupRes.rows[0]) {
      await client.query(
        `UPDATE public.crypto_deposits
         SET status = 'Under Review',
             discrepancy_type = 'duplicate_tx',
             review_notes = $1
         WHERE id = $2`,
        [`Duplicate tx_hash ${txHash} already associated with deposit ${dupRes.rows[0].id}.`, dep.id]
      );
      await client.query(
        `INSERT INTO public.compliance_alerts (
          user_id, alert_type, severity, title, description, related_resource_type, related_resource_id
        ) VALUES ($1, 'withdrawal_anomaly', 'high', 'Duplicate Deposit Tx Hash Attempt', $2, 'crypto_deposit', $3)`,
        [dep.user_id, `Tx hash ${txHash} submitted for multiple deposit records.`, dep.id]
      );
      return {
        ok: false as const,
        error: new AppError(
          "This transaction hash has already been claimed by another deposit and has been flagged for compliance review.",
          409,
          "DUPLICATE_TX_HASH"
        ),
      };
    }

    // 2. Wrong-network heuristic check before RPC call
    const hint = detectTxHashNetworkHint(txHash);
    if (hint !== "UNKNOWN" && hint !== dep.network) {
      await client.query(
        `UPDATE public.crypto_deposits
         SET tx_hash = $1,
             status = 'Under Review',
             discrepancy_type = 'wrong_network',
             review_notes = $2
         WHERE id = $3`,
        [txHash, `Submitted ${hint} transaction hash on ${dep.network} deposit.`, dep.id]
      );
      await client.query(
        `INSERT INTO public.compliance_alerts (
          user_id, alert_type, severity, title, description, related_resource_type, related_resource_id
        ) VALUES ($1, 'wrong_network_deposit', 'medium', 'Wrong-Network Deposit Detected', $2, 'crypto_deposit', $3)`,
        [dep.user_id, `User submitted ${hint} hash (${txHash}) against a ${dep.network} deposit.`, dep.id]
      );
      return {
        ok: true as const,
        data: { depositId: dep.id, status: "Under Review", discrepancyType: "wrong_network" },
      };
    }

    // 3. Independent blockchain RPC verification
    const verification = await verifyOnChainUsdtDeposit(
      {
        network: dep.network,
        txHash,
        expectedToAddress: dep.deposit_address,
        expectedContractAddress: dep.token_contract_address,
      },
      adapters
    );

    if (!verification.found) {
      return {
        ok: true as const,
        data: {
          depositId: dep.id,
          status: dep.status,
          confirmations: 0,
          message: verification.errorReason ?? "Transaction not yet visible on chain.",
        },
      };
    }

    // Wrong token contract or destination mismatch -> Under Review
    if (!verification.succeeded || !verification.amount) {
      const discrepancy = !verification.contractMatched
        ? "wrong_contract"
        : !verification.destinationMatched
        ? "wrong_network"
        : "suspicious";

      await client.query(
        `UPDATE public.crypto_deposits
         SET tx_hash = $1,
             status = 'Under Review',
             discrepancy_type = $2,
             confirmations = $3,
             review_notes = $4
         WHERE id = $5`,
        [
          txHash,
          discrepancy,
          verification.confirmations,
          verification.errorReason ?? "On-chain verification mismatch",
          dep.id,
        ]
      );

      await client.query(
        `INSERT INTO public.compliance_alerts (
          user_id, alert_type, severity, title, description, related_resource_type, related_resource_id
        ) VALUES ($1, 'wrong_network_deposit', 'high', 'Deposit Verification Mismatch', $2, 'crypto_deposit', $3)`,
        [dep.user_id, verification.errorReason ?? "On-chain verification failed.", dep.id]
      );

      return {
        ok: true as const,
        data: {
          depositId: dep.id,
          status: "Under Review",
          discrepancyType: discrepancy,
          errorReason: verification.errorReason,
        },
      };
    }

    // Record raw verified blockchain_transactions row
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
        dep.network,
        txHash,
        verification.blockNumber,
        verification.blockTimestamp,
        verification.fromAddress ?? "unknown",
        verification.toAddress ?? dep.deposit_address,
        verification.contractAddress ?? dep.token_contract_address,
        toDbNumeric(verification.amount, 18),
        verification.confirmations,
        JSON.stringify(verification.rawPayload),
        dep.id,
      ]
    );

    // 4. Underpayment / Overpayment check against expected_amount
    const limitsRes = await client.query<{
      setting_value: { underpaymentToleranceUsdt?: string };
    }>(`SELECT setting_value FROM public.platform_settings WHERE setting_key = 'deposits.limits'`);
    const tolerance = d(limitsRes.rows[0]?.setting_value?.underpaymentToleranceUsdt ?? "0.50");

    let discrepancyType: "none" | "underpayment" | "overpayment" = "none";
    if (dep.expected_amount) {
      const expected = d(dep.expected_amount);
      if (lt(verification.amount, sub(expected, tolerance))) {
        discrepancyType = "underpayment";
      } else if (gt(verification.amount, add(expected, tolerance))) {
        discrepancyType = "overpayment";
      }
    }

    if (discrepancyType !== "none") {
      await client.query(
        `UPDATE public.crypto_deposits
         SET tx_hash = $1,
             from_address = $2,
             received_amount = $3,
             confirmations = $4,
             discrepancy_type = $5,
             status = 'Under Review',
             detected_at = COALESCE(detected_at, NOW()),
             review_notes = $6
         WHERE id = $7`,
        [
          txHash,
          verification.fromAddress,
          toDbNumeric(verification.amount, 18),
          verification.confirmations,
          discrepancyType,
          `Expected ${dep.expected_amount} USDT, verified on-chain ${verification.amount.toString()} USDT.`,
          dep.id,
        ]
      );

      await client.query(
        `INSERT INTO public.compliance_alerts (
          user_id, alert_type, severity, title, description, related_resource_type, related_resource_id
        ) VALUES ($1, 'underpayment_discrepancy', 'medium', $2, $3, 'crypto_deposit', $4)`,
        [
          dep.user_id,
          `Deposit ${discrepancyType} detected`,
          `Expected ${dep.expected_amount} USDT, received ${verification.amount.toString()} USDT on ${dep.network} (${txHash}).`,
          dep.id,
        ]
      );

      return {
        ok: true as const,
        data: {
          depositId: dep.id,
          status: "Under Review",
          discrepancyType,
          receivedAmount: verification.amount.toString(),
          confirmations: verification.confirmations,
        },
      };
    }

    // 5. Confirmation threshold check & ledger posting
    const reachedThreshold = verification.confirmations >= dep.required_confirmations;
    const clearingAcc = await getSystemLedgerAccountId(client, "platform_external_clearing");
    const userPendingAcc = await getUserLedgerAccountId(client, dep.user_id, "user_pending");
    const userAvailAcc = await getUserLedgerAccountId(client, dep.user_id, "user_available");
    const treasuryAcc = await getSystemLedgerAccountId(
      client,
      dep.network === "BEP20" ? "platform_treasury_bep20" : "platform_treasury_trc20"
    );

    if (!reachedThreshold) {
      // Post pending entry idempotently if not already posted
      if (!dep.ledger_transaction_id) {
        const pendingTx = await postLedgerTransaction(client, {
          referenceId: `DEP_PENDING:${dep.id}`,
          userId: dep.user_id,
          transactionType: "deposit_pending",
          amount: verification.amount,
          description: `USDT ${dep.network} deposit detected (${txHash}), awaiting ${dep.required_confirmations} confirmations`,
          metadata: { depositId: dep.id, txHash, network: dep.network },
          legs: [
            { accountId: clearingAcc, entryType: "DEBIT", amount: verification.amount },
            {
              accountId: userPendingAcc,
              userId: dep.user_id,
              entryType: "CREDIT",
              amount: verification.amount,
            },
          ],
        });
        if (!pendingTx.idempotentHit) {
          await lockAndAdjustWallet(client, dep.user_id, "USDT", {
            pendingDelta: verification.amount,
          });
        }
        await client.query(
          `UPDATE public.crypto_deposits
           SET tx_hash = $1,
               from_address = $2,
               received_amount = $3,
               confirmations = $4,
               status = 'Confirming',
               detected_at = COALESCE(detected_at, NOW()),
               ledger_transaction_id = $5
           WHERE id = $6`,
          [
            txHash,
            verification.fromAddress,
            toDbNumeric(verification.amount, 18),
            verification.confirmations,
            pendingTx.transactionId,
            dep.id,
          ]
        );

        await dispatchNotification(client, {
          userId: dep.user_id,
          templateCode: "deposit_detected",
          category: "deposit",
          variables: {
            network: dep.network,
            amount: verification.amount.toFixed(2),
            txHash,
          },
          fallbackTitle: `USDT Deposit Detected (${dep.network})`,
          fallbackMessage: `${verification.amount.toString()} USDT detected (${verification.confirmations}/${dep.required_confirmations} confirmations).`,
        });
      } else {
        await client.query(
          `UPDATE public.crypto_deposits
           SET confirmations = $1, status = 'Confirming'
           WHERE id = $2`,
          [verification.confirmations, dep.id]
        );
      }

      return {
        ok: true as const,
        data: {
          depositId: dep.id,
          status: "Confirming",
          confirmations: verification.confirmations,
          requiredConfirmations: dep.required_confirmations,
          receivedAmount: verification.amount.toString(),
        },
      };
    }

    // Reached confirmations -> Confirmed -> Credited via double-entry ledger!
    const hadPendingTx = Boolean(dep.ledger_transaction_id);
    const creditLegs = hadPendingTx
      ? [
          { accountId: treasuryAcc, entryType: "DEBIT" as const, amount: verification.amount },
          { accountId: clearingAcc, entryType: "CREDIT" as const, amount: verification.amount },
          {
            accountId: userPendingAcc,
            userId: dep.user_id,
            entryType: "DEBIT" as const,
            amount: verification.amount,
          },
          {
            accountId: userAvailAcc,
            userId: dep.user_id,
            entryType: "CREDIT" as const,
            amount: verification.amount,
          },
        ]
      : [
          { accountId: treasuryAcc, entryType: "DEBIT" as const, amount: verification.amount },
          {
            accountId: userAvailAcc,
            userId: dep.user_id,
            entryType: "CREDIT" as const,
            amount: verification.amount,
          },
        ];

    const creditTx = await postLedgerTransaction(client, {
      referenceId: `DEP_CREDIT:${dep.id}`,
      userId: dep.user_id,
      transactionType: "deposit_credited",
      amount: verification.amount,
      description: `Confirmed ${dep.network} USDT deposit credited (${txHash})`,
      metadata: {
        depositId: dep.id,
        txHash,
        network: dep.network,
        confirmations: verification.confirmations,
      },
      legs: creditLegs,
    });

    if (!creditTx.idempotentHit) {
      await lockAndAdjustWallet(client, dep.user_id, "USDT", {
        pendingDelta: hadPendingTx ? verification.amount.negated() : new Decimal(0),
        availableDelta: verification.amount,
      });
    }

    await client.query(
      `UPDATE public.crypto_deposits
       SET tx_hash = $1,
           from_address = $2,
           received_amount = $3,
           confirmations = $4,
           status = 'Credited',
           detected_at = COALESCE(detected_at, NOW()),
           confirmed_at = COALESCE(confirmed_at, NOW()),
           credited_at = NOW(),
           ledger_transaction_id = $5
       WHERE id = $6`,
      [
        txHash,
        verification.fromAddress,
        toDbNumeric(verification.amount, 18),
        verification.confirmations,
        creditTx.transactionId,
        dep.id,
      ]
    );

    await dispatchNotification(client, {
      userId: dep.user_id,
      templateCode: "deposit_confirmed",
      category: "deposit",
      variables: {
        network: dep.network,
        amount: verification.amount.toFixed(2),
      },
      fallbackTitle: "USDT Deposit Confirmed & Credited",
      fallbackMessage: `Your ${verification.amount.toString()} USDT deposit on ${dep.network} has been credited.`,
    });

    await recordAuditLog(client, {
      actorUserId: input.actorUserId ?? dep.user_id,
      actorRole: "system",
      eventType: "deposit.credited",
      resourceType: "crypto_deposit",
      resourceId: dep.id,
      details: {
        network: dep.network,
        txHash,
        amount: verification.amount.toString(),
        confirmations: verification.confirmations,
      },
    });

    await client.query("SAVEPOINT sp_deposit_ref_comm");
    try {
      await distributeDepositReferralCommissions(client, {
        depositorUserId: dep.user_id,
        depositReferenceId: `DEP_COMM:${dep.id}`,
        depositAmount: verification.amount.toString(),
        depositSourceLabel: `${dep.network} deposit (${txHash.slice(0, 12)}...)`,
        actorUserId: input.actorUserId ?? dep.user_id,
      });
      await client.query("RELEASE SAVEPOINT sp_deposit_ref_comm");
    } catch (refErr) {
      await client.query("ROLLBACK TO SAVEPOINT sp_deposit_ref_comm");
      console.error("[deposits] Non-fatal referral commission error:", refErr);
    }

    return {
      ok: true as const,
      data: {
        depositId: dep.id,
        status: "Credited",
        confirmations: verification.confirmations,
        receivedAmount: verification.amount.toString(),
        ledgerTransactionId: creditTx.transactionId,
      },
    };
  });

  if (!outcome.ok) throw outcome.error;
  return outcome.data;
}

/**
 * Admin review resolution for deposits marked Under Review (underpayment, overpayment, etc.).
 */
export async function adminResolveDepositReview(input: {
  depositId: string;
  adminUserId: string;
  decision: "credit_verified_amount" | "mark_failed";
  notes: string;
}) {
  const hasGatewayReq = await withSystemContext(async (client) => {
    const r = await client.query<{ id: string }>(
      `SELECT id FROM public.crypto_deposit_requests
       WHERE id = $1 OR crypto_deposit_id = $1 LIMIT 1`,
      [input.depositId]
    );
    return Boolean(r.rows[0]);
  });

  if (hasGatewayReq) {
    return adminResolveGatewayDepositReview({
      requestId: input.depositId,
      adminUserId: input.adminUserId,
      decision: input.decision,
      notes: input.notes,
    });
  }

  return withSystemContext(async (client) => {
    const depRes = await client.query<{
      id: string;
      user_id: string;
      network: "BEP20" | "TRC20";
      received_amount: string | null;
      tx_hash: string | null;
      status: string;
      ledger_transaction_id: string | null;
    }>(
      `SELECT id, user_id, network, received_amount::text, tx_hash, status, ledger_transaction_id
       FROM public.crypto_deposits WHERE id = $1 FOR UPDATE`,
      [input.depositId]
    );
    const dep = depRes.rows[0];
    if (!dep) {
      throw new AppError("Deposit not found.", 404, "DEPOSIT_NOT_FOUND");
    }
    if (dep.status !== "Under Review") {
      throw new AppError("Deposit is not in Under Review state.", 400, "INVALID_STATE");
    }

    if (input.decision === "mark_failed") {
      await client.query(
        `UPDATE public.crypto_deposits
         SET status = 'Failed', review_notes = $1, reviewed_by = $2, reviewed_at = NOW()
         WHERE id = $3`,
        [input.notes, input.adminUserId, dep.id]
      );
      await recordAdminAction(client, {
        adminUserId: input.adminUserId,
        actionType: "deposit_marked_failed",
        targetType: "crypto_deposit",
        targetId: dep.id,
        reason: input.notes,
      });
      return { depositId: dep.id, status: "Failed" };
    }

    if (!dep.received_amount || !gte(dep.received_amount, 0) || !gt(dep.received_amount, 0)) {
      throw new AppError(
        "Cannot credit a deposit without a positive on-chain verified received_amount.",
        400,
        "NO_VERIFIED_AMOUNT"
      );
    }

    const amount = d(dep.received_amount);
    const userAvailAcc = await getUserLedgerAccountId(client, dep.user_id, "user_available");
    const treasuryAcc = await getSystemLedgerAccountId(
      client,
      dep.network === "BEP20" ? "platform_treasury_bep20" : "platform_treasury_trc20"
    );

    const creditTx = await postLedgerTransaction(client, {
      referenceId: `DEP_ADMIN_CREDIT:${dep.id}`,
      userId: dep.user_id,
      transactionType: "deposit_credited",
      amount,
      description: `Compliance-reviewed ${dep.network} USDT deposit credited (${dep.tx_hash ?? dep.id})`,
      createdBy: input.adminUserId,
      legs: [
        { accountId: treasuryAcc, entryType: "DEBIT", amount },
        { accountId: userAvailAcc, userId: dep.user_id, entryType: "CREDIT", amount },
      ],
    });

    if (!creditTx.idempotentHit) {
      await lockAndAdjustWallet(client, dep.user_id, "USDT", { availableDelta: amount });
    }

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
      [input.notes, input.adminUserId, creditTx.transactionId, dep.id]
    );

    await recordAdminAction(client, {
      adminUserId: input.adminUserId,
      actionType: "deposit_review_credited",
      targetType: "crypto_deposit",
      targetId: dep.id,
      reason: input.notes,
      newState: { creditedAmount: amount.toString() },
    });

    await client.query("SAVEPOINT sp_deposit_ref_comm");
    try {
      await distributeDepositReferralCommissions(client, {
        depositorUserId: dep.user_id,
        depositReferenceId: `DEP_COMM:${dep.id}`,
        depositAmount: amount.toString(),
        depositSourceLabel: `Admin-approved ${dep.network} deposit (${dep.id.slice(0, 8)})`,
        actorUserId: input.adminUserId,
      });
      await client.query("RELEASE SAVEPOINT sp_deposit_ref_comm");
    } catch (refErr) {
      await client.query("ROLLBACK TO SAVEPOINT sp_deposit_ref_comm");
      console.error("[deposits] Non-fatal admin-credit referral commission error:", refErr);
    }

    return { depositId: dep.id, status: "Credited", creditedAmount: amount.toString() };
  });
}

/**
 * Background worker cycle checking all in-flight deposits with a submitted tx_hash.
 */
export async function runDepositMonitorCycle(adapters?: BlockchainAdaptersOverride) {
  const gatewayTelemetry = await runGatewaySyncCycle(adapters).catch((err) => ({
    error: err instanceof Error ? err.message : "Gateway cycle error",
  }));

  const candidates = await withSystemContext(async (client) => {
    const res = await client.query<{ id: string; tx_hash: string }>(
      `SELECT d.id, d.tx_hash
       FROM public.crypto_deposits d
       LEFT JOIN public.crypto_deposit_requests r ON r.crypto_deposit_id = d.id
       WHERE d.tx_hash IS NOT NULL
         AND r.id IS NULL
         AND d.status IN ('Awaiting Payment', 'Detected', 'Confirming', 'Confirmed')
       ORDER BY d.created_at ASC
       LIMIT 50`
    );
    return res.rows;
  });

  const results: Array<{ depositId: string; result?: unknown; error?: string; telemetry?: unknown }> = [];
  for (const row of candidates) {
    try {
      const result = await verifyAndProgressDeposit(
        { depositId: row.id, txHash: row.tx_hash },
        adapters
      );
      results.push({ depositId: row.id, result });
    } catch (err) {
      results.push({
        depositId: row.id,
        error: err instanceof Error ? err.message : "Unknown error",
      });
    }
  }
  if (results.length === 0) {
    results.push({ depositId: "gateway-cycle", telemetry: gatewayTelemetry });
  }
  return results;
}
