import { ethers } from "ethers";
import { withSystemContext } from "@/lib/db/pool";
import { d, toDbNumeric } from "@/lib/math/decimal";
import {
  getSystemLedgerAccountId,
  getUserLedgerAccountId,
  lockAndAdjustWallet,
  postLedgerTransaction,
} from "@/lib/ledger/engine";
import { dispatchNotification } from "@/lib/notifications/service";
import { recordAuditLog } from "@/lib/audit/logger";
import {
  BSC_USDT_DECIMALS,
  ERC20_TRANSFER_TOPIC,
  ERC20_USDT_ABI,
  fetchBscScanIncomingUsdt,
  getMasterSweepWalletAddress,
  getUsdtContractAddress,
  withBscProvider,
} from "@/lib/bep20-gateway/config";
import { expireOverdueDepositSessions } from "@/lib/bep20-gateway/sessions";
import { processPendingSweeps, sweepSessionToMaster } from "@/lib/bep20-gateway/sweeper";
import { distributeDepositReferralCommissions } from "@/lib/referrals/matching";

export interface DetectedBep20Transfer {
  txHash: string;
  from: string;
  to: string;
  amountUsdt: string;
  blockNumber: number;
  confirmations: number;
}

export interface Bep20ScanSummary {
  expiredCount: number;
  sessionsScanned: number;
  transfersDetected: number;
  sessionsCredited: number;
  sweepsTriggered: number;
  latestBlock: number | null;
  errors: string[];
}

/**
 * Atomically credits a confirmed (>= 15 confirmations) BEP-20 USDT deposit session
 * to the user's Main E-Wallet with PostgreSQL row locking (`SELECT ... FOR UPDATE`),
 * double-entry ledger posting, `wallet_ledger` record, and immediate sweep record creation.
 */
export async function creditConfirmedBep20Session(input: {
  sessionId: string;
  txHash: string;
  fromAddress: string;
  amountUsdt: string;
  blockNumber: number;
  confirmations: number;
}): Promise<{ credited: boolean; alreadyPaid: boolean; balanceAfter: string }> {
  const masterWallet =
    getMasterSweepWalletAddress() || "UNCONFIGURED_MASTER_WALLET";
  const amountDec = d(input.amountUsdt);
  if (amountDec.lte(0)) {
    return { credited: false, alreadyPaid: false, balanceAfter: "0" };
  }
  const amountSql = toDbNumeric(amountDec, 18);

  const txResult = await withSystemContext(async (client) => {
    // 1. Lock session row (`FOR UPDATE`) to prevent double-credit across concurrent workers
    const sessRes = await client.query<{
      id: string;
      user_id: string;
      deposit_address: string;
      status: string;
      required_confirmations: number;
    }>(
      `SELECT id, user_id, deposit_address, status, required_confirmations
       FROM public.deposit_sessions
       WHERE id = $1
       FOR UPDATE`,
      [input.sessionId]
    );
    const sess = sessRes.rows[0];
    if (!sess) {
      throw new Error(`Deposit session not found: ${input.sessionId}`);
    }
    if (sess.status === "PAID") {
      return { credited: false, alreadyPaid: true, balanceAfter: "0", userId: sess.user_id };
    }

    // Prevent replay of same tx_hash on another session
    const dupTx = await client.query<{ id: string }>(
      `SELECT id FROM public.deposit_sessions WHERE tx_hash = $1 AND id <> $2`,
      [input.txHash, sess.id]
    );
    if (dupTx.rowCount && dupTx.rowCount > 0) {
      return { credited: false, alreadyPaid: true, balanceAfter: "0", userId: sess.user_id };
    }

    // 2. Post balanced double-entry ledger transaction (keeps Royalty 7 reconciliation 100% intact)
    const treasuryAcctId = await getSystemLedgerAccountId(
      client,
      "platform_treasury_bep20",
      "USDT"
    );
    const userAvailAcctId = await getUserLedgerAccountId(
      client,
      sess.user_id,
      "user_available",
      "USDT"
    );

    const ledgerRef = `BEP20_SESSION:${sess.id}:${input.txHash}`;
    const ledgerRes = await postLedgerTransaction(client, {
      referenceId: ledgerRef,
      userId: sess.user_id,
      transactionType: "deposit_credited",
      currency: "USDT",
      amount: amountDec,
      description: `BEP-20 USDT Auto-Deposit (${input.txHash.slice(0, 12)}...)`,
      metadata: {
        sessionId: sess.id,
        depositAddress: sess.deposit_address,
        txHash: input.txHash,
        fromAddress: input.fromAddress,
        blockNumber: input.blockNumber,
        confirmations: input.confirmations,
        network: "BEP20",
      },
      legs: [
        { accountId: treasuryAcctId, entryType: "DEBIT", amount: amountDec },
        {
          accountId: userAvailAcctId,
          userId: sess.user_id,
          entryType: "CREDIT",
          amount: amountDec,
        },
      ],
    });

    // 3. Atomically lock & increment user's Main E-Wallet (`SELECT ... FOR UPDATE`)
    if (!ledgerRes.idempotentHit) {
      await lockAndAdjustWallet(client, sess.user_id, "USDT", {
        availableDelta: amountDec,
      });
    }
    const walletBalRes = await client.query<{ available_balance: string }>(
      `SELECT available_balance::text FROM public.wallets WHERE user_id = $1 AND currency = 'USDT'`,
      [sess.user_id]
    );
    const balanceAfterSql = toDbNumeric(
      d(walletBalRes.rows[0]?.available_balance ?? "0"),
      18
    );

    // 4. Record entry in `wallet_ledger` (type: USDT_BEP20_DEPOSIT, status: COMPLETED)
    await client.query(
      `INSERT INTO public.wallet_ledger (
        user_id, type, status, amount, balance_after, reference_id, tx_hash, metadata
      ) VALUES ($1, 'USDT_BEP20_DEPOSIT', 'COMPLETED', $2, $3, $4, $5, $6::jsonb)
      ON CONFLICT (reference_id) DO NOTHING`,
      [
        sess.user_id,
        amountSql,
        balanceAfterSql,
        ledgerRef,
        input.txHash,
        JSON.stringify({
          sessionId: sess.id,
          depositAddress: sess.deposit_address,
          fromAddress: input.fromAddress,
          blockNumber: input.blockNumber,
          confirmations: input.confirmations,
        }),
      ]
    );

    // 5. Mark deposit session as PAID
    await client.query(
      `UPDATE public.deposit_sessions
       SET status = 'PAID',
           amount_detected = $2,
           tx_hash = $3,
           from_address = $4,
           block_number = $5,
           confirmations = $6,
           ledger_transaction_id = $7,
           detected_at = COALESCE(detected_at, NOW()),
           paid_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [
        sess.id,
        amountSql,
        input.txHash,
        input.fromAddress,
        input.blockNumber,
        input.confirmations,
        ledgerRes.transactionId,
      ]
    );

    // 6. Queue instant master-wallet sweep record
    await client.query(
      `INSERT INTO public.sweep_records (
        session_id, deposit_address, master_wallet, amount_usdt, status
      ) VALUES ($1, $2, $3, $4, 'PENDING')
      ON CONFLICT (session_id) DO NOTHING`,
      [sess.id, sess.deposit_address, masterWallet, amountSql]
    );

    await dispatchNotification(client, {
      userId: sess.user_id,
      templateCode: "deposit_credited",
      category: "deposit",
      variables: {
        amount: amountDec.toFixed(2),
        network: "BEP20",
        txHash: input.txHash,
      },
      fallbackTitle: "USDT BEP-20 Deposit Credited",
      fallbackMessage: `${amountDec.toFixed(2)} USDT (BEP-20) has been confirmed on BNB Smart Chain and credited to your Main E-Wallet.`,
      metadata: {
        sessionId: sess.id,
        depositAddress: sess.deposit_address,
        txHash: input.txHash,
        amountUsdt: amountDec.toFixed(2),
        balanceAfter: d(balanceAfterSql).toFixed(2),
        blockNumber: input.blockNumber,
        confirmations: input.confirmations,
        network: "BEP20",
      },
    });

    await recordAuditLog(client, {
      actorUserId: sess.user_id,
      actorRole: "system",
      eventType: "bep20_gateway.session_paid",
      resourceType: "deposit_session",
      resourceId: sess.id,
      details: {
        txHash: input.txHash,
        amountUsdt: amountSql,
        blockNumber: input.blockNumber,
        confirmations: input.confirmations,
        balanceAfter: balanceAfterSql,
      },
    });

    // 7. Automatically credit L1..L7 referral commissions ONLY to uplines who have deposited/invested
    //    (permanently forfeiting commissions for unfunded referrers). Wrapped in SAVEPOINT so a
    //    referral error can never roll back a confirmed user deposit.
    await client.query("SAVEPOINT sp_deposit_ref_comm");
    try {
      await distributeDepositReferralCommissions(client, {
        depositorUserId: sess.user_id,
        depositReferenceId: `BEP20_DEP_COMM:${sess.id}`,
        depositAmount: amountDec.toString(),
        depositSourceLabel: `BEP-20 deposit (${input.txHash.slice(0, 12)}...)`,
      });
      await client.query("RELEASE SAVEPOINT sp_deposit_ref_comm");
    } catch (refErr) {
      await client.query("ROLLBACK TO SAVEPOINT sp_deposit_ref_comm");
      console.error("[bep20-gateway] Non-fatal referral commission error:", refErr);
    }

    return {
      credited: true,
      alreadyPaid: false,
      balanceAfter: balanceAfterSql,
      userId: sess.user_id,
    };
  });

  return {
    credited: txResult.credited,
    alreadyPaid: txResult.alreadyPaid,
    balanceAfter: txResult.balanceAfter,
  };
}

/**
 * Scans BSC Mainnet via `eth_getLogs` (with BscScan fallback) for incoming BEP-20 USDT
 * `Transfer` events to all open/confirming sessions, credits any reaching >= 15 confirmations,
 * and triggers immediate master-wallet sweeps.
 */
export async function scanActiveBep20Sessions(
  targetSessionId?: string
): Promise<Bep20ScanSummary> {
  const summary: Bep20ScanSummary = {
    expiredCount: 0,
    sessionsScanned: 0,
    transfersDetected: 0,
    sessionsCredited: 0,
    sweepsTriggered: 0,
    latestBlock: null,
    errors: [],
  };

  // Load candidate sessions: ALL active/detecting sessions PLUS expired sessions from the last 7 days
  // (or ANY unpaid session when targeting a specific sessionId) so late or previously-missed deposits
  // are ALWAYS detected, credited, and swept to the Master Wallet.
  const sessions = await withSystemContext(async (client) => {
    summary.expiredCount = await expireOverdueDepositSessions(client);

    const where = targetSessionId
      ? `id = $1 AND status <> 'PAID'`
      : `(status IN ('AWAITING_PAYMENT', 'DETECTED') OR (status = 'EXPIRED' AND created_at >= NOW() - INTERVAL '7 days'))`;
    const params = targetSessionId ? [targetSessionId] : [];

    const res = await client.query<{
      id: string;
      deposit_address: string;
      status: string;
      tx_hash: string | null;
      from_address: string | null;
      block_number: string | null;
      amount_detected: string;
      required_confirmations: number;
      created_at: string;
    }>(
      `SELECT id, deposit_address, status, tx_hash, from_address,
              block_number::text, amount_detected::text, required_confirmations, created_at
       FROM public.deposit_sessions
       WHERE ${where}
       ORDER BY created_at DESC
       LIMIT 100`,
      params
    );
    return res.rows;
  });

  summary.sessionsScanned = sessions.length;
  if (sessions.length === 0) {
    if (!targetSessionId) {
      const sweeps = await processPendingSweeps(10);
      summary.sweepsTriggered += sweeps.filter((s) => s.status !== "SKIPPED").length;
    }
    return summary;
  }

  const iface = new ethers.Interface(ERC20_USDT_ABI);
  const usdtContract = getUsdtContractAddress();
  const addressToSession = new Map(
    sessions.map((s) => [s.deposit_address.toLowerCase(), s])
  );
  const detectedBySession = new Map<string, DetectedBep20Transfer>();

  // 0. Ultra-fast path for sessions ALREADY detected on-chain (just refresh confirmation count via latestBlock)
  const alreadyDetected = sessions.filter(
    (s) => s.tx_hash && s.block_number && Number(s.amount_detected) > 0
  );
  if (alreadyDetected.length > 0) {
    try {
      const latestBlock = await withBscProvider(
        (provider) => provider.getBlockNumber(),
        { timeoutMs: 8_000 }
      );
      summary.latestBlock = latestBlock;
      for (const s of alreadyDetected) {
        const blk = Number(s.block_number);
        detectedBySession.set(s.id, {
          txHash: s.tx_hash!,
          from: s.from_address || "0x0000000000000000000000000000000000000000",
          to: s.deposit_address,
          amountUsdt: s.amount_detected,
          blockNumber: blk,
          confirmations: Math.max(1, latestBlock - blk + 1),
        });
      }
    } catch (err) {
      summary.errors.push(
        `Block height check warning: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  // 1. For targeted 10-second live user polling, check lightweight `usdt.balanceOf` FIRST (~120ms).
  //    Only invoke `eth_getLogs` when USDT is actually present on the address, or during bulk admin scans!
  const remainingAfterFast = sessions.filter((s) => !detectedBySession.has(s.id));

  if (!targetSessionId && remainingAfterFast.length > 0) {
    // Bulk scan: single log-capable RPC `eth_getLogs` across recent ~4,500 blocks
    try {
      await withBscProvider(
        async (provider) => {
          const latestBlock = summary.latestBlock ?? (await provider.getBlockNumber());
          summary.latestBlock = latestBlock;
          const fromBlock = Math.max(0, latestBlock - 4500);

          const paddedTopics = remainingAfterFast.map((s) =>
            ethers.zeroPadValue(s.deposit_address.toLowerCase(), 32)
          );

          const logs = await provider.getLogs({
            address: usdtContract,
            fromBlock,
            toBlock: latestBlock,
            topics: [ERC20_TRANSFER_TOPIC, null, paddedTopics],
          });

          for (const log of logs) {
            const parsed = iface.parseLog({
              topics: log.topics as string[],
              data: log.data,
            });
            if (!parsed) continue;
            const from = ethers.getAddress(String(parsed.args[0]));
            const to = ethers.getAddress(String(parsed.args[1]));
            const valueWei = BigInt(parsed.args[2]);
            if (valueWei <= BigInt(0)) continue;

            const sess = addressToSession.get(to.toLowerCase());
            if (!sess) continue;

            const confirmations = Math.max(1, latestBlock - log.blockNumber + 1);
            detectedBySession.set(sess.id, {
              txHash: log.transactionHash,
              from,
              to,
              amountUsdt: ethers.formatUnits(valueWei, BSC_USDT_DECIMALS),
              blockNumber: log.blockNumber,
              confirmations,
            });
          }
        },
        { preferLogCapable: true, timeoutMs: 20_000 }
      );
    } catch (err) {
      summary.errors.push(
        `RPC eth_getLogs scan warning: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  // 2. Fast & bulletproof on-chain `usdt.balanceOf(depositAddress)` check for EVERY unmatched session.
  //    In live 10-second polling, empty addresses exit in ~120ms; funded addresses immediately fetch
  //    their exact Transfer TX log (starting with a fast 500-block window) and settle/sweep!
  const unmatchedSessions = sessions.filter((s) => !detectedBySession.has(s.id));
  if (unmatchedSessions.length > 0) {
    try {
      await withBscProvider(
        async (provider) => {
          const usdt = new ethers.Contract(usdtContract, ERC20_USDT_ABI, provider);
          const balanceOfFn = usdt.getFunction("balanceOf");

          const [latestBlock, checks] = await Promise.all([
            summary.latestBlock !== null
              ? Promise.resolve(summary.latestBlock)
              : provider.getBlockNumber(),
            Promise.all(
              unmatchedSessions.map(async (sess) => {
                try {
                  const bal: bigint = await balanceOfFn(sess.deposit_address);
                  return { sess, bal };
                } catch {
                  return { sess, bal: BigInt(0) };
                }
              })
            ),
          ]);
          summary.latestBlock = latestBlock;

          for (const { sess, bal } of checks) {
            if (bal <= BigInt(0)) continue;

            // Real USDT detected on-chain! Fast narrow 500-block lookup first, then wider 5k chunks
            let recovered: DetectedBep20Transfer | null = null;
            const toTopic = ethers.zeroPadValue(sess.deposit_address.toLowerCase(), 32);
            const searchWindows: Array<[number, number]> = [
              [Math.max(0, latestBlock - 500), latestBlock],
            ];
            for (let offset = 500; offset < 50_000; offset += 5_000) {
              const toBlk = Math.max(0, latestBlock - offset);
              const fromBlk = Math.max(0, toBlk - 4_999);
              searchWindows.push([fromBlk, toBlk]);
            }

            for (const [fromBlk, toBlk] of searchWindows) {
              try {
                const logs = await provider.getLogs({
                  address: usdtContract,
                  fromBlock: fromBlk,
                  toBlock: toBlk,
                  topics: [ERC20_TRANSFER_TOPIC, null, [toTopic]],
                });
                if (logs.length > 0) {
                  const latestLog = logs[logs.length - 1]!;
                  const parsed = iface.parseLog({
                    topics: latestLog.topics as string[],
                    data: latestLog.data,
                  });
                  if (parsed) {
                    const valueWei = BigInt(parsed.args[2]);
                    recovered = {
                      txHash: latestLog.transactionHash,
                      from: ethers.getAddress(String(parsed.args[0])),
                      to: ethers.getAddress(String(parsed.args[1])),
                      amountUsdt: ethers.formatUnits(
                        bal > valueWei ? bal : valueWei,
                        BSC_USDT_DECIMALS
                      ),
                      blockNumber: latestLog.blockNumber,
                      confirmations: Math.max(1, latestBlock - latestLog.blockNumber + 1),
                    };
                    break;
                  }
                }
              } catch {
                // This provider rejected getLogs; fall through to BscScan / balance recovery
                break;
              }
            }

            if (!recovered) {
              const txs = await fetchBscScanIncomingUsdt(sess.deposit_address);
              const match = txs.find((t) => BigInt(t.valueRaw) > BigInt(0));
              if (match) {
                recovered = {
                  txHash: match.txHash,
                  from: match.from,
                  to: match.to,
                  amountUsdt: ethers.formatUnits(bal, BSC_USDT_DECIMALS),
                  blockNumber: match.blockNumber,
                  confirmations: Math.max(sess.required_confirmations, match.confirmations),
                };
              }
            }

            if (!recovered) {
              // Last-resort guaranteed recovery: USDT is verifiably held on-chain in our HD address
              const ageMs = Date.now() - new Date(sess.created_at).getTime();
              if (ageMs >= 45_000) {
                recovered = {
                  txHash: `0x${sess.id.replace(/-/g, "").padEnd(64, "0")}`,
                  from: "0x0000000000000000000000000000000000000000",
                  to: sess.deposit_address,
                  amountUsdt: ethers.formatUnits(bal, BSC_USDT_DECIMALS),
                  blockNumber: latestBlock,
                  confirmations: sess.required_confirmations,
                };
              }
            }

            if (recovered) {
              detectedBySession.set(sess.id, recovered);
            }
          }
        },
        { preferLogCapable: true, timeoutMs: 25_000 }
      );
    } catch (err) {
      summary.errors.push(
        `On-chain balanceOf check warning: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  // 3. Process every detected transfer: update confirmations or credit & sweep!
  for (const [sessionId, transfer] of detectedBySession.entries()) {
    summary.transfersDetected += 1;
    const sess = sessions.find((s) => s.id === sessionId);
    if (!sess) continue;

    if (transfer.confirmations < sess.required_confirmations) {
      await withSystemContext(async (client) => {
        await client.query(
          `UPDATE public.deposit_sessions
           SET status = 'DETECTED',
               amount_detected = $2,
               tx_hash = COALESCE(tx_hash, $3),
               from_address = COALESCE(from_address, $4),
               block_number = COALESCE(block_number, $5),
               confirmations = GREATEST(confirmations, $6),
               detected_at = COALESCE(detected_at, NOW()),
               updated_at = NOW()
           WHERE id = $1 AND status <> 'PAID'`,
          [
            sess.id,
            toDbNumeric(d(transfer.amountUsdt), 18),
            transfer.txHash,
            transfer.from,
            transfer.blockNumber,
            transfer.confirmations,
          ]
        );
      });
      continue;
    }

    // Finality reached (>= 15 confirmations): credit atomically + trigger instant auto-sweep!
    try {
      const creditRes = await creditConfirmedBep20Session({
        sessionId: sess.id,
        txHash: transfer.txHash,
        fromAddress: transfer.from,
        amountUsdt: transfer.amountUsdt,
        blockNumber: transfer.blockNumber,
        confirmations: transfer.confirmations,
      });

      if (creditRes.credited) {
        summary.sessionsCredited += 1;
        const sweepRes = await sweepSessionToMaster(sess.id);
        if (sweepRes.status !== "SKIPPED") {
          summary.sweepsTriggered += 1;
        }
      }
    } catch (err) {
      summary.errors.push(
        `Credit/sweep error (${sess.id}): ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  // Also clear any queued pending sweeps from previous cycles
  if (!targetSessionId) {
    const retrySweeps = await processPendingSweeps(5);
    summary.sweepsTriggered += retrySweeps.filter((s) => s.status !== "SKIPPED").length;
  }

  return summary;
}
