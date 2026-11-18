import crypto from "node:crypto";
import { withSystemContext } from "@/lib/db/pool";
import {
  createBep20Adapter,
  scanBep20BlockRange,
  verifyBep20UsdtTransfer,
  type ScannedTransferEvent,
} from "@/lib/blockchain/bep20";
import {
  createTrc20Adapter,
  scanTrc20TransferEvents,
  verifyTrc20UsdtTransfer,
} from "@/lib/blockchain/trc20";
import { detectTxHashNetworkHint } from "@/lib/blockchain/address";
import type { BlockchainAdaptersOverride } from "@/lib/blockchain/verifier";
import { getGatewayNetworkConfig } from "@/lib/gateway/networks";
import { getMonitoredDepositAddresses } from "@/lib/gateway/address-manager";
import {
  expireStaleDepositRequests,
  handleChainReorg,
  processVerifiedInboundTransfer,
  recordPaymentAuditLog,
} from "@/lib/gateway/processor";
import { recordAuditLog } from "@/lib/audit/logger";
import { dispatchNotification } from "@/lib/notifications/service";
import { AppError } from "@/lib/security/http";
import { eq, toDbNumeric } from "@/lib/math/decimal";

/**
 * Independently verifies a transaction hash against live blockchain RPC and progresses
 * the corresponding gateway payment request & ledger accounting.
 */
export async function verifyAndProgressGatewayDeposit(
  input: {
    depositId: string;
    txHash: string;
    actorUserId?: string;
    enforceOwnerId?: string;
    source?: "user_verify" | "listener" | "webhook";
  },
  adapters?: BlockchainAdaptersOverride
) {
  const txHash = input.txHash.trim();

  // Resolve target request + network details cleanly (supports either gateway requestId or legacy crypto_deposit_id)
  const meta = await withSystemContext(async (client) => {
    const res = await client.query<{
      id: string;
      user_id: string;
      network_code: "BEP20" | "TRC20";
      token_symbol: string;
      deposit_address: string;
      token_contract: string;
      status: string;
      crypto_deposit_id: string | null;
    }>(
      `SELECT id, user_id, network_code, token_symbol, deposit_address, token_contract, status, crypto_deposit_id
       FROM public.crypto_deposit_requests
       WHERE id = $1 OR crypto_deposit_id = $1
       LIMIT 1`,
      [input.depositId]
    );
    if (!res.rows[0]) return null;
    const netCfg = await getGatewayNetworkConfig(
      client,
      res.rows[0].network_code,
      res.rows[0].token_symbol
    );
    return { req: res.rows[0], netCfg };
  });

  if (!meta) {
    throw new AppError("Deposit record not found.", 404, "DEPOSIT_NOT_FOUND");
  }

  if (input.enforceOwnerId && meta.req.user_id !== input.enforceOwnerId) {
    throw new AppError("Access denied.", 403, "FORBIDDEN");
  }

  // Wrong-network tx hash format heuristic before RPC query
  const hint = detectTxHashNetworkHint(txHash);
  if (hint !== "UNKNOWN" && hint !== meta.req.network_code) {
    await withSystemContext(async (client) => {
      await client.query(
        `UPDATE public.crypto_deposit_requests
         SET tx_hash = $1, status = 'Under Review', discrepancy_type = 'wrong_network', review_notes = $2
         WHERE id = $3`,
        [
          txHash,
          `Submitted ${hint} transaction hash on ${meta.req.network_code} deposit.`,
          meta.req.id,
        ]
      );
      if (meta.req.crypto_deposit_id) {
        await client.query(
          `UPDATE public.crypto_deposits
           SET tx_hash = $1, status = 'Under Review', discrepancy_type = 'wrong_network', review_notes = $2
           WHERE id = $3`,
          [
            txHash,
            `Submitted ${hint} transaction hash on ${meta.req.network_code} deposit.`,
            meta.req.crypto_deposit_id,
          ]
        );
      }
      await client.query(
        `INSERT INTO public.compliance_alerts (
          user_id, alert_type, severity, title, description, related_resource_type, related_resource_id
        ) VALUES ($1, 'wrong_network_deposit', 'medium', 'Wrong-Network Deposit Detected', $2, 'crypto_deposit_request', $3)`,
        [
          meta.req.user_id,
          `User submitted ${hint} hash (${txHash}) against a ${meta.req.network_code} deposit.`,
          meta.req.id,
        ]
      );
      await recordPaymentAuditLog(client, {
        depositRequestId: meta.req.id,
        actorUserId: input.actorUserId ?? meta.req.user_id,
        actorType: "processor",
        eventType: "payment.wrong_network_hash",
        previousStatus: meta.req.status,
        newStatus: "Under Review",
        txHash,
      });
    });

    return {
      requestId: meta.req.id,
      depositId: meta.req.crypto_deposit_id ?? meta.req.id,
      status: "Under Review",
      confirmations: 0,
      discrepancyType: "wrong_network",
    };
  }

  // Query blockchain node outside DB transaction lock so RPC latency never holds row locks
  const verification =
    meta.req.network_code === "BEP20"
      ? await verifyBep20UsdtTransfer(
          txHash,
          meta.req.deposit_address,
          meta.req.token_contract,
          adapters?.bep20 ??
            createBep20Adapter({
              rpcUrl: meta.netCfg.rpcUrl,
              rpcFallbackUrl: meta.netCfg.rpcFallbackUrl,
              chainId: meta.netCfg.chainId,
            }),
          meta.netCfg.token.decimals
        )
      : await verifyTrc20UsdtTransfer(
          txHash,
          meta.req.deposit_address,
          meta.req.token_contract,
          adapters?.trc20 ??
            createTrc20Adapter({
              rpcUrl: meta.netCfg.rpcUrl,
              rpcFallbackUrl: meta.netCfg.rpcFallbackUrl,
            }),
          meta.netCfg.token.decimals
        );

  return withSystemContext((client) =>
    processVerifiedInboundTransfer(client, {
      requestId: meta.req.id,
      txHash,
      source: input.source ?? "user_verify",
      actorUserId: input.actorUserId,
      enforceOwnerId: input.enforceOwnerId,
      verification,
    })
  );
}

/**
 * Matches a block-scanned on-chain Transfer event to a user deposit request
 * (only auto-matching when ownership is unambiguous) or logs it for reconciliation.
 */
async function handleScannedInboundEvent(
  event: ScannedTransferEvent,
  requiredConfirmations: number
): Promise<{ matchedRequestId: string | null; status: string }> {
  return withSystemContext(async (client) => {
    // Skip if already linked and credited/reviewed
    const existingTx = await client.query<{ deposit_request_id: string | null; status: string }>(
      `SELECT deposit_request_id, status FROM public.crypto_transactions
       WHERE network_code = $1 AND LOWER(tx_hash) = LOWER($2) AND log_index = $3`,
      [event.network, event.txHash, event.logIndex]
    );

    let targetRequestId = existingTx.rows[0]?.deposit_request_id ?? null;

    if (!targetRequestId) {
      // Check if an existing deposit request already claimed this tx_hash
      const claimedReq = await client.query<{ id: string }>(
        `SELECT id FROM public.crypto_deposit_requests
         WHERE LOWER(tx_hash) = LOWER($1) LIMIT 1`,
        [event.txHash]
      );
      if (claimedReq.rows[0]) {
        targetRequestId = claimedReq.rows[0].id;
      }
    }

    if (!targetRequestId) {
      // Look up custody address ownership
      const addrOwnerRes = await client.query<{
        id: string;
        user_id: string | null;
        is_unique_per_user: boolean;
      }>(
        `SELECT id, user_id, is_unique_per_user
         FROM public.crypto_deposit_addresses
         WHERE network_code = $1 AND LOWER(address) = LOWER($2) AND is_active = TRUE
         ORDER BY is_unique_per_user DESC, assigned_at DESC NULLS LAST
         LIMIT 1`,
        [event.network, event.toAddress]
      );

      const addrOwner = addrOwnerRes.rows[0];

      if (addrOwner && addrOwner.is_unique_per_user && addrOwner.user_id) {
        // Unique user deposit address -> match open request or auto-create request for this user!
        const openReq = await client.query<{ id: string }>(
          `SELECT id FROM public.crypto_deposit_requests
           WHERE user_id = $1
             AND network_code = $2
             AND LOWER(deposit_address) = LOWER($3)
             AND status IN ('Created', 'Waiting for Payment', 'Detected', 'Confirming')
             AND tx_hash IS NULL
           ORDER BY created_at DESC
           LIMIT 1`,
          [addrOwner.user_id, event.network, event.toAddress]
        );

        if (openReq.rows[0]) {
          targetRequestId = openReq.rows[0].id;
        } else {
          // Auto-provision payment request for direct transfer to user's assigned unique address
          const payRef = `SV-PAY-${event.network}-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
          const legRes = await client.query<{ id: string }>(
            `INSERT INTO public.crypto_deposits (
              user_id, currency, network, expected_amount, deposit_address,
              token_contract_address, required_confirmations, status
            ) VALUES ($1, 'USDT', $2, $3, $4, $5, $6, 'Awaiting Payment')
            RETURNING id`,
            [
              addrOwner.user_id,
              event.network,
              toDbNumeric(event.amount, 18),
              event.toAddress,
              event.contractAddress,
              requiredConfirmations,
            ]
          );
          const reqIns = await client.query<{ id: string }>(
            `INSERT INTO public.crypto_deposit_requests (
              payment_reference, user_id, network_code, token_symbol,
              deposit_address_id, deposit_address, token_contract,
              expected_amount, required_confirmations, status,
              expires_at, crypto_deposit_id
            ) VALUES (
              $1, $2, $3, 'USDT', $4, $5, $6, $7, $8, 'Waiting for Payment',
              NOW() + INTERVAL '24 hours', $9
            )
            RETURNING id`,
            [
              payRef,
              addrOwner.user_id,
              event.network,
              addrOwner.id,
              event.toAddress,
              event.contractAddress,
              toDbNumeric(event.amount, 18),
              requiredConfirmations,
              legRes.rows[0]!.id,
            ]
          );
          targetRequestId = reqIns.rows[0]!.id;
        }
      } else {
        // Shared treasury address: match ONLY if exact amount matches a single pending request
        const openShared = await client.query<{ id: string; expected_amount: string | null }>(
          `SELECT id, expected_amount::text FROM public.crypto_deposit_requests
           WHERE network_code = $1
             AND LOWER(deposit_address) = LOWER($2)
             AND status IN ('Created', 'Waiting for Payment')
             AND tx_hash IS NULL
           ORDER BY created_at ASC`,
          [event.network, event.toAddress]
        );
        const exactMatches = openShared.rows.filter(
          (r) => r.expected_amount && eq(r.expected_amount, event.amount)
        );
        if (exactMatches.length === 1) {
          targetRequestId = exactMatches[0]!.id;
        }
      }
    }

    if (!targetRequestId) {
      // Unmatched treasury transfer — store in crypto_transactions + log for admin review
      await client.query(
        `INSERT INTO public.crypto_transactions (
          network_code, token_symbol, direction, tx_hash, log_index,
          block_number, block_hash, block_timestamp, from_address, to_address,
          token_contract, amount, raw_amount_base_units, confirmations,
          verified_on_chain, status, raw_payload
        ) VALUES (
          $1, 'USDT', 'inbound', $2, $3,
          $4, $5, $6, $7, $8,
          $9, $10, $11, $12,
          TRUE, $13, $14::jsonb
        )
        ON CONFLICT (network_code, tx_hash, log_index) DO UPDATE
        SET confirmations = EXCLUDED.confirmations,
            status = EXCLUDED.status`,
        [
          event.network,
          event.txHash,
          event.logIndex,
          event.blockNumber,
          event.blockHash,
          event.blockTimestamp,
          event.fromAddress,
          event.toAddress,
          event.contractAddress,
          toDbNumeric(event.amount, 18),
          event.rawAmountBaseUnits,
          event.confirmations,
          event.confirmations >= requiredConfirmations ? "confirmed" : "confirming",
          JSON.stringify(event.rawPayload),
        ]
      );
      await client.query(
        `INSERT INTO public.crypto_network_logs (
          network_code, log_type, severity, block_number, message, details
        ) VALUES ($1, 'tx_detected', 'warn', $2, $3, $4::jsonb)`,
        [
          event.network,
          event.blockNumber,
          `Unmatched inbound ${event.amount.toString()} USDT transfer (${event.txHash}) to shared treasury; awaiting user tx hash or admin assignment.`,
          JSON.stringify({ txHash: event.txHash, toAddress: event.toAddress, amount: event.amount.toString() }),
        ]
      );
      return { matchedRequestId: null, status: "unmatched_shared_treasury" };
    }

    const result = await processVerifiedInboundTransfer(client, {
      requestId: targetRequestId,
      txHash: event.txHash,
      source: "listener",
      verification: {
        found: true,
        succeeded: true,
        network: event.network,
        txHash: event.txHash,
        blockNumber: event.blockNumber,
        blockHash: event.blockHash,
        blockTimestamp: event.blockTimestamp,
        logIndex: event.logIndex,
        confirmations: event.confirmations,
        contractAddress: event.contractAddress,
        contractMatched: true,
        fromAddress: event.fromAddress,
        toAddress: event.toAddress,
        destinationMatched: true,
        amount: event.amount,
        rawAmountBaseUnits: event.rawAmountBaseUnits,
        rawPayload: event.rawPayload,
      },
    });

    await client.query(
      `INSERT INTO public.crypto_network_logs (
        network_code, log_type, severity, block_number, message, details
      ) VALUES ($1, 'tx_detected', 'info', $2, $3, $4::jsonb)`,
      [
        event.network,
        event.blockNumber,
        `Listener detected ${event.amount.toString()} USDT (${event.txHash}) -> request ${targetRequestId} [${result.status}]`,
        JSON.stringify(result),
      ]
    );

    return { matchedRequestId: targetRequestId, status: result.status };
  });
}

/**
 * Tracks outbound withdrawal transaction confirmations and completes Processing payouts once finalized.
 */
async function syncOutboundWithdrawals(
  networkCode: "BEP20" | "TRC20",
  adapters?: BlockchainAdaptersOverride
) {
  const rows = await withSystemContext(async (client) => {
    const res = await client.query<{
      id: string;
      withdrawal_request_id: string;
      withdrawal_id: string;
      tx_hash: string;
      required_confirmations: number;
      user_id: string;
      destination_address: string;
      net_amount: string;
      token_contract: string;
    }>(
      `SELECT wt.id, wt.withdrawal_request_id, wt.withdrawal_id, wt.tx_hash,
              wt.required_confirmations, wr.user_id, wr.destination_address,
              wr.net_amount::text, tok.contract_address AS token_contract
       FROM public.crypto_withdrawal_transactions wt
       JOIN public.crypto_withdrawal_requests wr ON wr.id = wt.withdrawal_request_id
       JOIN public.crypto_tokens tok ON tok.network_code = wt.network_code AND tok.symbol = 'USDT'
       WHERE wt.network_code = $1 AND wt.status IN ('broadcasted', 'confirming')
       LIMIT 25`,
      [networkCode]
    );
    return res.rows;
  });

  if (rows.length === 0) return 0;
  const netCfg = await withSystemContext((c) => getGatewayNetworkConfig(c, networkCode));
  let updated = 0;

  for (const w of rows) {
    try {
      const verification =
        networkCode === "BEP20"
          ? await verifyBep20UsdtTransfer(
              w.tx_hash,
              w.destination_address,
              w.token_contract,
              adapters?.bep20 ??
                createBep20Adapter({
                  rpcUrl: netCfg.rpcUrl,
                  rpcFallbackUrl: netCfg.rpcFallbackUrl,
                  chainId: netCfg.chainId,
                }),
              netCfg.token.decimals
            )
          : await verifyTrc20UsdtTransfer(
              w.tx_hash,
              w.destination_address,
              w.token_contract,
              adapters?.trc20 ??
                createTrc20Adapter({
                  rpcUrl: netCfg.rpcUrl,
                  rpcFallbackUrl: netCfg.rpcFallbackUrl,
                }),
              netCfg.token.decimals
            );

      if (!verification.found) continue;

      await withSystemContext(async (client) => {
        if (!verification.succeeded) {
          await client.query(
            `UPDATE public.crypto_withdrawal_transactions
             SET status = 'failed', block_number = $1, confirmations = $2, raw_receipt = $3::jsonb
             WHERE id = $4`,
            [
              verification.blockNumber,
              verification.confirmations,
              JSON.stringify(verification.rawPayload),
              w.id,
            ]
          );
          await recordAuditLog(client, {
            actorRole: "system",
            eventType: "withdrawal.onchain_failed",
            resourceType: "crypto_withdrawal",
            resourceId: w.withdrawal_id,
            details: { txHash: w.tx_hash, reason: verification.errorReason },
          });
          return;
        }

        const reached = verification.confirmations >= w.required_confirmations;
        await client.query(
          `UPDATE public.crypto_withdrawal_transactions
           SET block_number = $1,
               block_hash = $2,
               confirmations = $3,
               status = $4,
               confirmed_at = CASE WHEN $5 THEN COALESCE(confirmed_at, NOW()) ELSE NULL END,
               raw_receipt = $6::jsonb
           WHERE id = $7`,
          [
            verification.blockNumber,
            verification.blockHash ?? null,
            verification.confirmations,
            reached ? "confirmed" : "confirming",
            reached,
            JSON.stringify(verification.rawPayload),
            w.id,
          ]
        );

        await client.query(
          `INSERT INTO public.crypto_transactions (
            network_code, token_symbol, direction, tx_hash, log_index,
            block_number, block_hash, block_timestamp, from_address, to_address,
            token_contract, amount, confirmations, verified_on_chain, status, withdrawal_request_id, raw_payload
          ) VALUES ($1, 'USDT', 'outbound', $2, 0, $3, $4, $5, $6, $7, $8, $9, $10, TRUE, $11, $12, $13::jsonb)
          ON CONFLICT (network_code, tx_hash, log_index) DO UPDATE
          SET confirmations = EXCLUDED.confirmations, status = EXCLUDED.status`,
          [
            networkCode,
            w.tx_hash,
            verification.blockNumber,
            verification.blockHash ?? null,
            verification.blockTimestamp,
            verification.fromAddress ?? "treasury",
            w.destination_address,
            w.token_contract,
            w.net_amount,
            verification.confirmations,
            reached ? "confirmed" : "confirming",
            w.withdrawal_request_id,
            JSON.stringify(verification.rawPayload),
          ]
        );

        if (reached) {
          await client.query(
            `UPDATE public.crypto_withdrawal_requests
             SET status = 'Completed', signing_status = 'confirmed'
             WHERE id = $1 AND status <> 'Completed'`,
            [w.withdrawal_request_id]
          );
          await client.query(
            `UPDATE public.crypto_withdrawals
             SET status = 'Completed', completed_at = COALESCE(completed_at, NOW())
             WHERE id = $1 AND status IN ('Processing', 'Completed')`,
            [w.withdrawal_id]
          );
          await recordPaymentAuditLog(client, {
            withdrawalRequestId: w.withdrawal_request_id,
            actorType: "listener",
            eventType: "withdrawal.onchain_confirmed",
            previousStatus: "Processing",
            newStatus: "Completed",
            txHash: w.tx_hash,
            amount: w.net_amount,
            details: { confirmations: verification.confirmations },
          });
          await dispatchNotification(client, {
            userId: w.user_id,
            templateCode: "withdrawal_completed",
            category: "withdrawal",
            variables: {
              network: networkCode,
              amount: w.net_amount,
              txHash: w.tx_hash,
            },
            fallbackTitle: "Withdrawal Settled On-Chain",
            fallbackMessage: `Your ${w.net_amount} USDT withdrawal on ${networkCode} reached ${verification.confirmations} confirmations (${w.tx_hash}).`,
          });
        }
        updated++;
      });
    } catch {
      // swallow per-item RPC error to continue remaining withdrawals
    }
  }

  return updated;
}

/**
 * Scans one blockchain network sequentially from checkpoint, checks reorgs,
 * processes detected transfers, updates in-flight confirmations, and tracks withdrawals.
 */
export async function syncNetworkBlockListener(
  networkCode: "BEP20" | "TRC20",
  adapters?: BlockchainAdaptersOverride
) {
  const startMs = Date.now();
  const setup = await withSystemContext(async (client) => {
    const netCfg = await getGatewayNetworkConfig(client, networkCode);
    const monitoredAddresses = await getMonitoredDepositAddresses(client, networkCode);
    const cpRes = await client.query<{
      last_scanned_block: string;
      last_scanned_block_hash: string | null;
    }>(
      `SELECT last_scanned_block::text, last_scanned_block_hash
       FROM public.crypto_block_checkpoints WHERE network_code = $1`,
      [networkCode]
    );

    await client.query(
      `UPDATE public.crypto_block_checkpoints SET status = 'scanning' WHERE network_code = $1`,
      [networkCode]
    );

    return {
      netCfg,
      monitoredAddresses,
      lastScannedBlock: Number(cpRes.rows[0]?.last_scanned_block ?? 0),
      lastScannedBlockHash: cpRes.rows[0]?.last_scanned_block_hash ?? null,
    };
  });

  if (!setup.netCfg.isActive) {
    await withSystemContext((c) =>
      c.query(`UPDATE public.crypto_block_checkpoints SET status = 'idle' WHERE network_code = $1`, [
        networkCode,
      ])
    );
    return {
      networkCode,
      skipped: true,
      reason: "Network disabled",
      detectedCount: 0,
      reorgDetected: false,
    };
  }

  try {
    const scanResult =
      networkCode === "BEP20"
        ? await scanBep20BlockRange(
            {
              contractAddress: setup.netCfg.token.contractAddress,
              decimals: setup.netCfg.token.decimals,
              monitoredAddresses: setup.monitoredAddresses,
              lastScannedBlock: setup.lastScannedBlock,
              expectedLastBlockHash: setup.lastScannedBlockHash,
              batchSize: setup.netCfg.scanBatchSize,
              reorgRollbackBlocks: setup.netCfg.reorgRollbackBlocks,
            },
            adapters?.bep20 ??
              createBep20Adapter({
                rpcUrl: setup.netCfg.rpcUrl,
                rpcFallbackUrl: setup.netCfg.rpcFallbackUrl,
                chainId: setup.netCfg.chainId,
              })
          )
        : await scanTrc20TransferEvents(
            {
              contractAddress: setup.netCfg.token.contractAddress,
              decimals: setup.netCfg.token.decimals,
              monitoredAddresses: setup.monitoredAddresses,
              lastScannedBlock: setup.lastScannedBlock,
              expectedLastBlockHash: setup.lastScannedBlockHash,
              batchSize: setup.netCfg.scanBatchSize,
              reorgRollbackBlocks: setup.netCfg.reorgRollbackBlocks,
            },
            adapters?.trc20 ??
              createTrc20Adapter({
                rpcUrl: setup.netCfg.rpcUrl,
                rpcFallbackUrl: setup.netCfg.rpcFallbackUrl,
              })
          );

    if (scanResult.reorgDetected && scanResult.reorgRollbackToBlock !== null) {
      await withSystemContext((client) =>
        handleChainReorg(client, networkCode, scanResult.reorgRollbackToBlock!, {
          previousBlock: setup.lastScannedBlock,
          previousHash: setup.lastScannedBlockHash,
        })
      );
    }

    const processedEvents: Array<{ txHash: string; requestId: string | null; status: string }> = [];
    for (const ev of scanResult.events) {
      const outcome = await handleScannedInboundEvent(ev, setup.netCfg.requiredConfirmations);
      processedEvents.push({
        txHash: ev.txHash,
        requestId: outcome.matchedRequestId,
        status: outcome.status,
      });
    }

    // Also update all already-detected in-flight deposits on this network
    const inFlightRows = await withSystemContext(async (client) => {
      const res = await client.query<{ id: string; tx_hash: string }>(
        `SELECT id, tx_hash FROM public.crypto_deposit_requests
         WHERE network_code = $1
           AND tx_hash IS NOT NULL
           AND status IN ('Detected', 'Confirming', 'Confirmed')
         ORDER BY created_at ASC
         LIMIT 50`,
        [networkCode]
      );
      return res.rows;
    });

    for (const row of inFlightRows) {
      await verifyAndProgressGatewayDeposit(
        { depositId: row.id, txHash: row.tx_hash, source: "listener" },
        adapters
      ).catch(() => null);
    }

    const updatedWithdrawals = await syncOutboundWithdrawals(networkCode, adapters);
    const latencyMs = Date.now() - startMs;

    await withSystemContext(async (client) => {
      await expireStaleDepositRequests(client);

      await client.query(
        `UPDATE public.crypto_block_checkpoints
         SET last_scanned_block = $1,
             last_scanned_block_hash = $2,
             latest_chain_block = $3,
             status = 'idle',
             last_scan_at = NOW(),
             last_error = NULL
         WHERE network_code = $4`,
        [
          scanResult.scannedToBlock,
          scanResult.scannedBlockHash,
          scanResult.latestBlock,
          networkCode,
        ]
      );

      await client.query(
        `UPDATE public.crypto_networks
         SET health_status = 'healthy',
             last_health_check_at = NOW(),
             last_latency_ms = $1,
             last_error = NULL
         WHERE code = $2`,
        [latencyMs, networkCode]
      );

      await client.query(
        `INSERT INTO public.crypto_network_logs (
          network_code, log_type, severity, block_number, latency_ms, message, details
        ) VALUES ($1, 'scan', 'info', $2, $3, $4, $5::jsonb)`,
        [
          networkCode,
          scanResult.scannedToBlock,
          latencyMs,
          `Scanned blocks ${scanResult.fromBlock}..${scanResult.scannedToBlock} (head #${scanResult.latestBlock}); detected ${processedEvents.length} transfer(s), tracked ${inFlightRows.length} in-flight deposit(s).`,
          JSON.stringify({
            fromBlock: scanResult.fromBlock,
            scannedToBlock: scanResult.scannedToBlock,
            latestBlock: scanResult.latestBlock,
            detectedCount: processedEvents.length,
            inFlightChecked: inFlightRows.length,
            updatedWithdrawals,
          }),
        ]
      );
    });

    return {
      networkCode,
      fromBlock: scanResult.fromBlock,
      scannedToBlock: scanResult.scannedToBlock,
      latestBlock: scanResult.latestBlock,
      reorgDetected: scanResult.reorgDetected,
      detectedCount: processedEvents.length,
      inFlightChecked: inFlightRows.length,
      updatedWithdrawals,
      latencyMs,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Unknown listener error";
    const latencyMs = Date.now() - startMs;

    await withSystemContext(async (client) => {
      await client.query(
        `UPDATE public.crypto_block_checkpoints
         SET status = 'error', last_error = $1
         WHERE network_code = $2`,
        [errMsg, networkCode]
      );
      await client.query(
        `UPDATE public.crypto_networks
         SET health_status = 'degraded', last_error = $1, last_health_check_at = NOW()
         WHERE code = $2`,
        [errMsg, networkCode]
      );
      await client.query(
        `INSERT INTO public.crypto_network_logs (
          network_code, log_type, severity, latency_ms, message, details
        ) VALUES ($1, 'error', 'error', $2, $3, $4::jsonb)`,
        [
          networkCode,
          latencyMs,
          `${networkCode} listener scan failed: ${errMsg}`,
          JSON.stringify({ error: errMsg }),
        ]
      );
    });

    return {
      networkCode,
      error: errMsg,
      detectedCount: 0,
      reorgDetected: false,
      latencyMs,
    };
  }
}

/**
 * Full gateway sync cycle: BEP20 first, then TRC20.
 */
export async function runGatewaySyncCycle(adapters?: BlockchainAdaptersOverride) {
  const bep20 = await syncNetworkBlockListener("BEP20", adapters);
  const trc20 = await syncNetworkBlockListener("TRC20", adapters);
  return { bep20, trc20 };
}
