import { withSystemContext } from "@/lib/db/pool";
import {
  add,
  d,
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
import { isValidNetworkAddress } from "@/lib/blockchain/address";
import { dispatchExternalPayout } from "@/lib/blockchain/verifier";
import { getConfiguredDepositNetworkInfo } from "@/lib/deposits/service";
import { recordAdminAction, recordAuditLog } from "@/lib/audit/logger";
import { dispatchNotification } from "@/lib/notifications/service";
import { recordPaymentAuditLog } from "@/lib/gateway/processor";
import { getGatewayNetworkConfig } from "@/lib/gateway/networks";
import { AppError } from "@/lib/security/http";
import { WITHDRAWAL_FEE_PERCENT, isAllowedWithdrawalAmount } from "@/lib/withdrawals/rules";
import { verifyAndConsumeWithdrawalOtp } from "@/lib/withdrawals/otp";
import {
  createBep20WithdrawalPayoutRecord,
  executeTwoHopBep20Withdrawal,
  type Bep20WithdrawalPayoutView,
} from "@/lib/bep20-gateway/withdrawal-payout";
import { verifyBep20UsdtBeneficiaryAddress } from "@/lib/bep20-gateway/address-verifier";

export async function addAllowlistedWithdrawalAddress(input: {
  userId: string;
  network: "BEP20" | "TRC20";
  address: string;
  label: string;
  totpCode?: string;
}) {
  if (input.network !== "BEP20") {
    throw new AppError(
      "Only USDT (BEP20 / BNB Smart Chain) addresses are supported. TRC20 is not allowed.",
      400,
      "UNSUPPORTED_NETWORK"
    );
  }
  const addr = input.address.trim();
  if (!isValidNetworkAddress(input.network, addr)) {
    throw new AppError(
      `Invalid ${input.network} destination address format.`,
      400,
      "INVALID_WALLET_ADDRESS"
    );
  }

  return withSystemContext(async (client) => {
    const limitsRes = await client.query<{
      setting_value: { newAllowlistCoolingOffHours?: number };
    }>(`SELECT setting_value FROM public.platform_settings WHERE setting_key = 'withdrawals.limits'`);

    const coolingHours =
      limitsRes.rows[0]?.setting_value?.newAllowlistCoolingOffHours ?? 24;

    const inserted = await client.query<{ id: string; cooling_off_until: string }>(
      `INSERT INTO public.wallet_addresses (
        user_id, currency, network, address, address_purpose,
        label, is_allowlisted, is_active, verified_via_2fa, cooling_off_until
      ) VALUES (
        $1, 'USDT', $2, $3, 'withdrawal_allowlist',
        $4, TRUE, TRUE, TRUE, NOW() + make_interval(hours => $5)
      )
      ON CONFLICT (user_id, network, address, address_purpose) DO UPDATE
      SET label = EXCLUDED.label,
          is_allowlisted = TRUE,
          is_active = TRUE,
          verified_via_2fa = TRUE
      RETURNING id, cooling_off_until::text`,
      [input.userId, input.network, addr, input.label.trim(), coolingHours]
    );

    await recordAuditLog(client, {
      actorUserId: input.userId,
      actorRole: "user",
      eventType: "withdrawal.address_allowlisted",
      resourceType: "wallet_address",
      resourceId: inserted.rows[0]!.id,
      details: { network: input.network, address: addr, coolingHours },
    });

    return {
      addressId: inserted.rows[0]!.id,
      network: input.network,
      address: addr,
      coolingOffUntil: inserted.rows[0]!.cooling_off_until,
    };
  });
}

export async function submitWithdrawalRequest(input: {
  userId: string;
  network: "BEP20" | "TRC20";
  amount: string;
  destinationAddress: string;
  totpCode?: string;
  sourceWallet?: "available" | "roi" | "referral";
}) {
  if (input.network !== "BEP20") {
    throw new AppError(
      "Only USDT (BEP20 / BNB Smart Chain) withdrawals are supported. TRC20 is not allowed.",
      400,
      "UNSUPPORTED_NETWORK"
    );
  }
  const destAddr = input.destinationAddress.trim();
  if (!isValidNetworkAddress(input.network, destAddr)) {
    throw new AppError(
      `Invalid ${input.network} destination address.`,
      400,
      "INVALID_WALLET_ADDRESS"
    );
  }

  return withSystemContext(async (client) => {
    // 1. User status + jurisdiction checks
    const userRes = await client.query<{
      status: string;
      email_verified: boolean;
      jurisdiction_status: string;
      withdrawal_cooling_off_until: Date | null;
    }>(
      `SELECT u.status, u.email_verified,
              p.jurisdiction_status, p.withdrawal_cooling_off_until
       FROM public.users u
       JOIN public.user_profiles p ON p.user_id = u.id
       WHERE u.id = $1`,
      [input.userId]
    );
    const u = userRes.rows[0];
    if (!u) throw new AppError("User not found.", 404, "USER_NOT_FOUND");
    if (u.status === "suspended" || u.status === "locked" || u.status === "closed") {
      throw new AppError("Account is restricted and cannot request withdrawals.", 403, "ACCOUNT_INACTIVE");
    }
    if (u.jurisdiction_status !== "allowed") {
      throw new AppError("Withdrawals blocked under jurisdictional policy.", 403, "JURISDICTION_RESTRICTED");
    }
    if (
      u.withdrawal_cooling_off_until &&
      new Date(u.withdrawal_cooling_off_until) > new Date()
    ) {
      throw new AppError("Account is in a mandatory security cooling-off period.", 403, "COOLING_OFF_ACTIVE");
    }

    // 2. Allowlist & address cooling-off verification
    const allowRes = await client.query<{
      id: string;
      cooling_off_until: Date | null;
    }>(
      `SELECT id, cooling_off_until
       FROM public.wallet_addresses
       WHERE user_id = $1
         AND network = $2
         AND LOWER(address) = LOWER($3)
         AND address_purpose = 'withdrawal_allowlist'
         AND is_allowlisted = TRUE
         AND is_active = TRUE`,
      [input.userId, input.network, destAddr]
    );
    const allowlisted = allowRes.rows[0];
    if (!allowlisted) {
      throw new AppError(
        "Destination address must be allowlisted before requesting a withdrawal.",
        403,
        "ADDRESS_NOT_ALLOWLISTED"
      );
    }
    if (allowlisted.cooling_off_until && new Date(allowlisted.cooling_off_until) > new Date()) {
      throw new AppError(
        `Allowlisted address is in security cooling-off until ${new Date(allowlisted.cooling_off_until).toISOString()}.`,
        403,
        "ALLOWLIST_COOLING_OFF"
      );
    }

    // 3. Limits, fees & sanctions screening
    const settingsRes = await client.query<{
      setting_key: string;
      setting_value: Record<string, unknown>;
    }>(
      `SELECT setting_key, setting_value FROM public.platform_settings
       WHERE setting_key IN ('withdrawals.limits', 'compliance.jurisdictions')`
    );
    const limitsCfg = (settingsRes.rows.find((r) => r.setting_key === "withdrawals.limits")
      ?.setting_value ?? {}) as {
      minWithdrawalUsdt?: string;
      dailyLimitUsdt?: string;
      singleTxReviewThresholdUsdt?: string;
      networkFeeUsdt?: Record<string, string>;
    };
    const compCfg = (settingsRes.rows.find((r) => r.setting_key === "compliance.jurisdictions")
      ?.setting_value ?? {}) as {
      sanctionedAddresses?: string[];
    };

    const sanctioned = (compCfg.sanctionedAddresses ?? []).map((a) => a.toLowerCase());
    if (sanctioned.includes(destAddr.toLowerCase())) {
      await client.query(
        `INSERT INTO public.compliance_alerts (
          user_id, alert_type, severity, title, description, related_resource_type, related_resource_id
        ) VALUES ($1, 'sanctions_match', 'critical', 'Sanctioned Destination Withdrawal Blocked', $2, 'user', $3)`,
        [input.userId, `Blocked withdrawal attempt to sanctioned address ${destAddr}.`, input.userId]
      );
      throw new AppError(
        "Destination address failed sanctions screening.",
        403,
        "SANCTIONS_BLOCKED"
      );
    }

    const amount = d(input.amount);
    const minWithdraw = "10.00";
    const dailyLimit = limitsCfg.dailyLimitUsdt ?? "25000.00";
    const reviewThreshold = limitsCfg.singleTxReviewThresholdUsdt ?? "5000.00";

    if (lt(amount, minWithdraw)) {
      throw new AppError(`Minimum withdrawal is ${minWithdraw} USDT.`, 400, "BELOW_MIN_WITHDRAWAL");
    }
    if (!isAllowedWithdrawalAmount(amount.toString())) {
      throw new AppError(
        "Withdrawals must be in allowed steps: 10, 20 … 90, 100, 200 … 900, 1000, 2000 … 9000, 10000 and so on.",
        400,
        "INVALID_WITHDRAWAL_STEP"
      );
    }
    // 0% platform withdrawal fee — users receive 100% of requested withdrawal amount
    const fee = d(amount).mul(WITHDRAWAL_FEE_PERCENT).div(100);
    const netAmount = sub(amount, fee);
    if (!gt(netAmount, 0)) {
      throw new AppError("Withdrawal amount must be greater than zero.", 400, "AMOUNT_BELOW_FEE");
    }

    // Check rolling 24h withdrawal usage
    const dailySumRes = await client.query<{ used: string }>(
      `SELECT COALESCE(SUM(amount), 0)::text AS used
       FROM public.crypto_withdrawals
       WHERE user_id = $1
         AND created_at > NOW() - INTERVAL '24 hours'
         AND status NOT IN ('Rejected', 'Failed')`,
      [input.userId]
    );
    const projected24h = add(dailySumRes.rows[0]?.used ?? "0", amount);
    if (gt(projected24h, dailyLimit)) {
      throw new AppError(
        `Request exceeds 24-hour withdrawal limit of ${dailyLimit} USDT.`,
        400,
        "DAILY_LIMIT_EXCEEDED"
      );
    }

    // 4. Risk scoring
    const highValue = gte(amount, reviewThreshold);
    const riskScore = highValue ? 65 : 15;
    const initialStatus = highValue ? "Under Review" : "Pending";

    // 5. Lock source wallet balance -> restricted balance via double-entry ledger.
    // Deposits (principal) are non-refundable: only ROI and Referral profits may be withdrawn.
    const sourceWallet = input.sourceWallet ?? "roi";
    if (sourceWallet !== "roi" && sourceWallet !== "referral") {
      throw new AppError(
        "Deposits are non-refundable. Only profits in your ROI Wallet or Referral Wallet can be withdrawn.",
        400,
        "PRINCIPAL_NOT_WITHDRAWABLE"
      );
    }
    const sourceCategory = sourceWallet === "roi" ? "user_roi_wallet" : "user_referral_available";
    const sourceAcc = await getUserLedgerAccountId(client, input.userId, sourceCategory);
    const userRestrictedAcc = await getUserLedgerAccountId(client, input.userId, "user_restricted");

    await lockAndAdjustWallet(client, input.userId, "USDT", {
      roiDelta: sourceWallet === "roi" ? amount.negated() : undefined,
      referralDelta: sourceWallet === "referral" ? amount.negated() : undefined,
      restrictedDelta: amount,
    });

    const wRes = await client.query<{ id: string }>(
      `INSERT INTO public.crypto_withdrawals (
        user_id, currency, network, amount, fee_amount, net_amount,
        destination_address, allowlisted_address_id, mfa_verified_at,
        sanctions_check_status, risk_score, status, source_wallet
      ) VALUES ($1, 'USDT', $2, $3, $4, $5, $6, $7, NOW(), 'clear', $8, $9, $10)
      RETURNING id`,
      [
        input.userId,
        input.network,
        toDbNumeric(amount, 18),
        toDbNumeric(fee, 18),
        toDbNumeric(netAmount, 18),
        destAddr,
        allowlisted.id,
        riskScore,
        initialStatus,
        sourceWallet,
      ]
    );
    const withdrawalId = wRes.rows[0]!.id;

    const holdTx = await postLedgerTransaction(client, {
      referenceId: `WD_HOLD:${withdrawalId}`,
      userId: input.userId,
      transactionType: "withdrawal_hold",
      amount,
      description: `Funds reserved from ${sourceWallet.toUpperCase()} wallet for ${input.network} withdrawal (${withdrawalId})`,
      createdBy: input.userId,
      legs: [
        { accountId: sourceAcc, userId: input.userId, entryType: "DEBIT", amount },
        { accountId: userRestrictedAcc, userId: input.userId, entryType: "CREDIT", amount },
      ],
    });

    await client.query(
      `UPDATE public.crypto_withdrawals SET hold_ledger_transaction_id = $1 WHERE id = $2`,
      [holdTx.transactionId, withdrawalId]
    );

    const wdReqIns = await client.query<{ id: string }>(
      `INSERT INTO public.crypto_withdrawal_requests (
        withdrawal_id, user_id, network_code, token_symbol, amount, fee_amount, net_amount,
        destination_address, sanctions_status, risk_score, status, signing_status
      ) VALUES ($1, $2, $3, 'USDT', $4, $5, $6, $7, 'clear', $8, $9, 'pending_approval')
      RETURNING id`,
      [
        withdrawalId,
        input.userId,
        input.network,
        toDbNumeric(amount, 18),
        toDbNumeric(fee, 18),
        toDbNumeric(netAmount, 18),
        destAddr,
        riskScore,
        initialStatus,
      ]
    );

    await recordPaymentAuditLog(client, {
      withdrawalRequestId: wdReqIns.rows[0]!.id,
      actorUserId: input.userId,
      actorType: "user",
      eventType: "withdrawal.submitted",
      newStatus: initialStatus,
      amount: toDbNumeric(amount, 18),
      details: { network: input.network, destinationAddress: destAddr, riskScore },
    });

    if (highValue) {
      await client.query(
        `INSERT INTO public.compliance_alerts (
          user_id, alert_type, severity, title, description, related_resource_type, related_resource_id
        ) VALUES ($1, 'withdrawal_anomaly', 'medium', 'High-Value Withdrawal Queued for Review', $2, 'crypto_withdrawal', $3)`,
        [
          input.userId,
          `Withdrawal of ${amount.toString()} USDT to ${destAddr} exceeds single-tx review threshold (${reviewThreshold} USDT).`,
          withdrawalId,
        ]
      );
    }

    await dispatchNotification(client, {
      userId: input.userId,
      templateCode: "withdrawal_submitted",
      category: "withdrawal",
      variables: { amount: amount.toFixed(2), network: input.network },
      fallbackTitle: "Withdrawal Request Submitted",
      fallbackMessage: `Your withdrawal of ${amount.toString()} USDT on ${input.network} is queued for compliance review.`,
    });

    await recordAuditLog(client, {
      actorUserId: input.userId,
      actorRole: "user",
      eventType: "withdrawal.submitted",
      resourceType: "crypto_withdrawal",
      resourceId: withdrawalId,
      details: { network: input.network, amount: amount.toString(), fee: fee.toString(), status: initialStatus },
    });

    return {
      withdrawalId,
      status: initialStatus,
      amount: amount.toString(),
      feeAmount: fee.toString(),
      netAmount: netAmount.toString(),
      holdLedgerTransactionId: holdTx.transactionId,
    };
  });
}

export async function adminReviewWithdrawal(input: {
  withdrawalId: string;
  adminUserId: string;
  decision: "approve" | "reject";
  reason: string;
}) {
  return withSystemContext(async (client) => {
    const res = await client.query<{
      id: string;
      user_id: string;
      network: "BEP20" | "TRC20";
      amount: string;
      status: string;
      source_wallet: "available" | "roi" | "referral";
    }>(
      `SELECT id, user_id, network, amount::text, status, source_wallet
       FROM public.crypto_withdrawals WHERE id = $1 FOR UPDATE`,
      [input.withdrawalId]
    );
    const wd = res.rows[0];
    if (!wd) throw new AppError("Withdrawal not found.", 404, "WITHDRAWAL_NOT_FOUND");
    const canRejectUnbroadcasted =
      input.decision === "reject" &&
      (wd.status === "Approved" || wd.status === "Processing");
    if (
      wd.status !== "Pending" &&
      wd.status !== "Under Review" &&
      !canRejectUnbroadcasted
    ) {
      throw new AppError(
        `Cannot review withdrawal in status ${wd.status}.`,
        400,
        "INVALID_STATE"
      );
    }
    if (canRejectUnbroadcasted) {
      // Safety guard: NEVER refund if an on-chain Hop-2 payout was already broadcast to user!
      const txCheck = await client.query<{ tx_hash: string | null }>(
        `SELECT tx_hash FROM public.crypto_withdrawals WHERE id = $1`,
        [wd.id]
      );
      if (txCheck.rows[0]?.tx_hash) {
        throw new AppError(
          "Cannot reject withdrawal because an on-chain transfer has already been broadcast.",
          400,
          "ALREADY_BROADCASTED"
        );
      }
    }

    const amount = d(wd.amount);

    if (input.decision === "reject") {
      // Return funds to the same wallet they came from (profits stay withdrawable)
      const releaseCategory =
        wd.source_wallet === "roi"
          ? "user_roi_wallet"
          : wd.source_wallet === "referral"
          ? "user_referral_available"
          : "user_available";
      const userRestrictedAcc = await getUserLedgerAccountId(client, wd.user_id, "user_restricted");
      const userAvailAcc = await getUserLedgerAccountId(client, wd.user_id, releaseCategory);

      await lockAndAdjustWallet(client, wd.user_id, "USDT", {
        restrictedDelta: amount.negated(),
        availableDelta: wd.source_wallet === "available" ? amount : undefined,
        roiDelta: wd.source_wallet === "roi" ? amount : undefined,
        referralDelta: wd.source_wallet === "referral" ? amount : undefined,
      });

      await postLedgerTransaction(client, {
        referenceId: `WD_RELEASE:${wd.id}`,
        userId: wd.user_id,
        transactionType: "withdrawal_release",
        amount,
        description: `Released reserved funds after withdrawal rejection: ${input.reason}`,
        createdBy: input.adminUserId,
        legs: [
          { accountId: userRestrictedAcc, userId: wd.user_id, entryType: "DEBIT", amount },
          { accountId: userAvailAcc, userId: wd.user_id, entryType: "CREDIT", amount },
        ],
      });

      await client.query(
        `UPDATE public.crypto_withdrawals
         SET status = 'Rejected', rejection_reason = $1, reviewed_by = $2, reviewed_at = NOW()
         WHERE id = $3`,
        [input.reason, input.adminUserId, wd.id]
      );

      const rejReq = await client.query<{ id: string }>(
        `UPDATE public.crypto_withdrawal_requests
         SET status = 'Rejected', signing_status = 'rejected'
         WHERE withdrawal_id = $1
         RETURNING id`,
        [wd.id]
      );

      // Mark any unbroadcasted 2-hop payout record as failed/cancelled on rejection
      const payoutTblCheck = await client.query<{ has_payouts: boolean }>(
        `SELECT (to_regclass('public.bep20_withdrawal_payouts') IS NOT NULL) AS has_payouts`
      );
      if (payoutTblCheck.rows[0]?.has_payouts) {
        await client.query(
          `UPDATE public.bep20_withdrawal_payouts
           SET status = 'FAILED',
               error_log = $2,
               updated_at = NOW()
           WHERE withdrawal_id = $1 AND user_tx_hash IS NULL`,
          [wd.id, `Rejected: ${input.reason}`]
        );
      }
      await recordPaymentAuditLog(client, {
        withdrawalRequestId: rejReq.rows[0]?.id ?? null,
        actorUserId: input.adminUserId,
        actorType: "admin",
        eventType: "withdrawal.rejected",
        previousStatus: wd.status,
        newStatus: "Rejected",
        amount: wd.amount,
        details: { reason: input.reason },
      });

      await dispatchNotification(client, {
        userId: wd.user_id,
        templateCode: "withdrawal_reviewed",
        category: "withdrawal",
        variables: { amount: amount.toFixed(2), status: "Rejected" },
        fallbackTitle: "Withdrawal Request Rejected",
        fallbackMessage: `Your withdrawal of ${amount.toString()} USDT was rejected: ${input.reason}. Reserved funds returned to available balance.`,
      });

      await recordAdminAction(client, {
        adminUserId: input.adminUserId,
        actionType: "withdrawal_rejected",
        targetType: "crypto_withdrawal",
        targetId: wd.id,
        reason: input.reason,
      });

      return { withdrawalId: wd.id, status: "Rejected" };
    }

    await client.query(
      `UPDATE public.crypto_withdrawals
       SET status = 'Approved', reviewed_by = $1, reviewed_at = NOW()
       WHERE id = $2`,
      [input.adminUserId, wd.id]
    );

    const appReq = await client.query<{ id: string }>(
      `UPDATE public.crypto_withdrawal_requests
       SET status = 'Approved',
           signing_status = 'ready_for_signer',
           approval_count = approval_count + 1,
           approved_by = $1,
           approved_at = NOW()
       WHERE withdrawal_id = $2
       RETURNING id`,
      [input.adminUserId, wd.id]
    );
    await recordPaymentAuditLog(client, {
      withdrawalRequestId: appReq.rows[0]?.id ?? null,
      actorUserId: input.adminUserId,
      actorType: "admin",
      eventType: "withdrawal.approved",
      previousStatus: wd.status,
      newStatus: "Approved",
      amount: wd.amount,
      details: { reason: input.reason },
    });

    await dispatchNotification(client, {
      userId: wd.user_id,
      templateCode: "withdrawal_reviewed",
      category: "withdrawal",
      variables: { amount: amount.toFixed(2), status: "Approved" },
      fallbackTitle: "Withdrawal Transfer Dispatched",
      fallbackMessage: `Your withdrawal of ${amount.toFixed(2)} USDT has been confirmed and is now being transferred to your USDT (BEP-20) wallet.`,
    });

    await recordAdminAction(client, {
      adminUserId: input.adminUserId,
      actionType: "withdrawal_approved",
      targetType: "crypto_withdrawal",
      targetId: wd.id,
      reason: input.reason,
    });

    return { withdrawalId: wd.id, status: "Approved" };
  });
}

/**
 * Completes an approved withdrawal via either external KMS webhook OR an authorized
 * Finance Admin recording a verified on-chain treasury settlement tx hash.
 */
export async function settleApprovedWithdrawal(input: {
  withdrawalId: string;
  adminUserId: string;
  mode: "external_kms" | "manual_verified_hash";
  txHash?: string;
}) {
  return withSystemContext(async (client) => {
    const res = await client.query<{
      id: string;
      user_id: string;
      network: "BEP20" | "TRC20";
      amount: string;
      fee_amount: string;
      net_amount: string;
      destination_address: string;
      status: string;
    }>(
      `SELECT id, user_id, network, amount::text, fee_amount::text,
              net_amount::text, destination_address, status
       FROM public.crypto_withdrawals WHERE id = $1 FOR UPDATE`,
      [input.withdrawalId]
    );
    const wd = res.rows[0];
    if (!wd) throw new AppError("Withdrawal not found.", 404, "WITHDRAWAL_NOT_FOUND");
    if (wd.status !== "Approved" && wd.status !== "Processing") {
      throw new AppError(
        `Withdrawal must be Approved before settlement (current: ${wd.status}).`,
        400,
        "INVALID_STATE"
      );
    }

    let finalTxHash = input.txHash?.trim() ?? "";
    if (input.mode === "external_kms") {
      const netCfg = await getConfiguredDepositNetworkInfo(client, wd.network);
      const payoutRes = await dispatchExternalPayout({
        withdrawalId: wd.id,
        network: wd.network,
        destinationAddress: wd.destination_address,
        netAmountUsdt: d(wd.net_amount).toFixed(6),
        tokenContract: netCfg.contractAddress,
      });
      if (!payoutRes.txHash) {
        await client.query(
          `UPDATE public.crypto_withdrawals SET status = 'Processing', processed_at = NOW() WHERE id = $1`,
          [wd.id]
        );
        return { withdrawalId: wd.id, status: "Processing", providerReference: payoutRes.providerReference };
      }
      finalTxHash = payoutRes.txHash;
    } else if (!finalTxHash || finalTxHash.length < 20) {
      throw new AppError("A valid blockchain transaction hash is required.", 400, "INVALID_TX_HASH");
    }

    const total = d(wd.amount);
    const fee = d(wd.fee_amount);
    const net = d(wd.net_amount);

    const userRestrictedAcc = await getUserLedgerAccountId(client, wd.user_id, "user_restricted");
    const treasuryAcc = await getSystemLedgerAccountId(
      client,
      wd.network === "BEP20" ? "platform_treasury_bep20" : "platform_treasury_trc20"
    );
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

    await lockAndAdjustWallet(client, wd.user_id, "USDT", {
      restrictedDelta: total.negated(),
    });

    const settleTx = await postLedgerTransaction(client, {
      referenceId: `WD_SETTLE:${wd.id}`,
      userId: wd.user_id,
      transactionType: "withdrawal_settled",
      amount: total,
      description: `Settled ${wd.network} withdrawal (${finalTxHash})`,
      createdBy: input.adminUserId,
      legs,
    });

    await client.query(
      `UPDATE public.crypto_withdrawals
       SET status = 'Completed',
           tx_hash = $1,
           settlement_ledger_transaction_id = $2,
           processed_at = COALESCE(processed_at, NOW()),
           completed_at = NOW()
       WHERE id = $3`,
      [finalTxHash, settleTx.transactionId, wd.id]
    );

    const payoutTblCheck = await client.query<{ has_payouts: boolean }>(
      `SELECT (to_regclass('public.bep20_withdrawal_payouts') IS NOT NULL) AS has_payouts`
    );
    if (payoutTblCheck.rows[0]?.has_payouts) {
      await client.query(
        `UPDATE public.bep20_withdrawal_payouts
         SET status = 'COMPLETED',
             user_tx_hash = $2,
             confirmations = GREATEST(confirmations, required_confirmations),
             bscscan_verified_at = COALESCE(bscscan_verified_at, NOW()),
             completed_at = COALESCE(completed_at, NOW()),
             error_log = NULL,
             updated_at = NOW()
         WHERE withdrawal_id = $1`,
        [wd.id, finalTxHash]
      );
    }

    const netCfg = await getGatewayNetworkConfig(client, wd.network);
    const settledReq = await client.query<{ id: string }>(
      `UPDATE public.crypto_withdrawal_requests
       SET status = 'Completed',
           signing_status = 'signed_dispatched',
           signing_reference = COALESCE(signing_reference, $1)
       WHERE withdrawal_id = $2
       RETURNING id`,
      [input.mode, wd.id]
    );
    if (settledReq.rows[0]) {
      await client.query(
        `INSERT INTO public.crypto_withdrawal_transactions (
          withdrawal_request_id, withdrawal_id, network_code, tx_hash,
          required_confirmations, broadcast_provider, status
        ) VALUES ($1, $2, $3, $4, $5, $6, 'broadcasted')
        ON CONFLICT (tx_hash) DO NOTHING`,
        [
          settledReq.rows[0].id,
          wd.id,
          wd.network,
          finalTxHash,
          netCfg.requiredConfirmations,
          input.mode,
        ]
      );
      await client.query(
        `INSERT INTO public.crypto_transactions (
          network_code, token_symbol, direction, tx_hash, log_index,
          from_address, to_address, token_contract, amount, confirmations,
          verified_on_chain, status, withdrawal_request_id
        ) VALUES ($1, 'USDT', 'outbound', $2, 0, $3, $4, $5, $6, 0, FALSE, 'detected', $7)
        ON CONFLICT (network_code, tx_hash, log_index) DO NOTHING`,
        [
          wd.network,
          finalTxHash,
          netCfg.treasuryAddress || "treasury",
          wd.destination_address,
          netCfg.token.contractAddress,
          wd.net_amount,
          settledReq.rows[0].id,
        ]
      );
      await recordPaymentAuditLog(client, {
        withdrawalRequestId: settledReq.rows[0].id,
        actorUserId: input.adminUserId,
        actorType: "signer",
        eventType: "withdrawal.settled",
        previousStatus: wd.status,
        newStatus: "Completed",
        txHash: finalTxHash,
        amount: wd.net_amount,
        details: { mode: input.mode, ledgerTransactionId: settleTx.transactionId },
      });
    }

    await dispatchNotification(client, {
      userId: wd.user_id,
      templateCode: "withdrawal_completed",
      category: "withdrawal",
      variables: {
        amount: net.toFixed(2),
        network: wd.network,
        txHash: finalTxHash,
      },
      fallbackTitle: "Withdrawal Completed On-Chain",
      fallbackMessage: `Your withdrawal of ${net.toString()} USDT on ${wd.network} has completed. Tx: ${finalTxHash}`,
    });

    await recordAdminAction(client, {
      adminUserId: input.adminUserId,
      actionType: "withdrawal_settled",
      targetType: "crypto_withdrawal",
      targetId: wd.id,
      newState: { txHash: finalTxHash, netAmount: net.toString() },
    });

    return {
      withdrawalId: wd.id,
      status: "Completed",
      txHash: finalTxHash,
      settlementLedgerTransactionId: settleTx.transactionId,
    };
  });
}

/**
 * Automated BEP-20 Withdrawal with Email OTP verification + BscScan Verified Beneficiary.
 * Locks funds atomically, derives a unique BIP-44 Relay Wallet, and immediately dispatches
 * the 2-hop BEP-20 transfer (Master Wallet -> Unique Relay -> User) without Super Admin approval.
 */
export async function submitVerifiedOtpBep20Withdrawal(
  input: {
    userId: string;
    sourceWallet: "roi" | "referral";
    amount: string;
    destinationAddress: string;
    otpId: string;
    otpCode: string;
    beneficiaryLabel?: string;
  },
  opts?: {
    skipBscScanCheck?: boolean;
    skipOnChainBroadcast?: boolean;
  }
): Promise<{
  withdrawalId: string;
  status: string;
  estimatedCreditWindow: string;
  amount: string;
  feeAmount: string;
  netAmount: string;
  destinationAddress: string;
  holdLedgerTransactionId: string;
  payout: Bep20WithdrawalPayoutView | null;
}> {
  if (input.sourceWallet !== "roi" && input.sourceWallet !== "referral") {
    throw new AppError(
      "Deposits are non-refundable. Only profits in your ROI Wallet or Referral Wallet can be withdrawn.",
      400,
      "PRINCIPAL_NOT_WITHDRAWABLE"
    );
  }

  let destAddr = input.destinationAddress.trim();
  if (!opts?.skipBscScanCheck) {
    const check = await verifyBep20UsdtBeneficiaryAddress(destAddr);
    if (!check.valid || !check.normalizedAddress) {
      throw new AppError(check.reason, 400, check.code);
    }
    destAddr = check.normalizedAddress;
  } else if (!isValidNetworkAddress("BEP20", destAddr)) {
    throw new AppError("Invalid BEP20 destination address.", 400, "INVALID_WALLET_ADDRESS");
  }

  const created = await withSystemContext(async (client) => {
    // 1. User status & jurisdiction check
    const userRes = await client.query<{
      status: string;
      jurisdiction_status: string;
      withdrawal_cooling_off_until: Date | null;
    }>(
      `SELECT u.status, p.jurisdiction_status, p.withdrawal_cooling_off_until
       FROM public.users u
       JOIN public.user_profiles p ON p.user_id = u.id
       WHERE u.id = $1`,
      [input.userId]
    );
    const u = userRes.rows[0];
    if (!u) throw new AppError("User not found.", 404, "USER_NOT_FOUND");
    if (u.status === "suspended" || u.status === "locked" || u.status === "closed") {
      throw new AppError(
        "Account is restricted and cannot request withdrawals.",
        403,
        "ACCOUNT_INACTIVE"
      );
    }
    if (u.jurisdiction_status !== "allowed") {
      throw new AppError(
        "Withdrawals blocked under jurisdictional policy.",
        403,
        "JURISDICTION_RESTRICTED"
      );
    }
    if (u.withdrawal_cooling_off_until && new Date(u.withdrawal_cooling_off_until) > new Date()) {
      throw new AppError(
        "Account is in a mandatory security cooling-off period.",
        403,
        "COOLING_OFF_ACTIVE"
      );
    }

    // 2. Verify & consume single-use Email OTP bound to exact withdrawal parameters
    await verifyAndConsumeWithdrawalOtp(client, {
      userId: input.userId,
      otpId: input.otpId,
      otpCode: input.otpCode,
      sourceWallet: input.sourceWallet,
      amount: input.amount,
      destinationAddress: destAddr,
    });

    // 3. Ensure beneficiary is persisted as an active saved beneficiary
    const allowRes = await client.query<{ id: string }>(
      `INSERT INTO public.wallet_addresses (
        user_id, currency, network, address, address_purpose,
        label, is_allowlisted, is_active, verified_via_2fa, cooling_off_until,
        bscscan_verified, bscscan_verified_at
      ) VALUES (
        $1, 'USDT', 'BEP20', $2, 'withdrawal_allowlist',
        $3, TRUE, TRUE, TRUE, NULL, TRUE, NOW()
      )
      ON CONFLICT (user_id, network, address, address_purpose) DO UPDATE
      SET is_allowlisted = TRUE,
          is_active = TRUE,
          verified_via_2fa = TRUE,
          cooling_off_until = NULL,
          bscscan_verified = TRUE,
          bscscan_verified_at = COALESCE(public.wallet_addresses.bscscan_verified_at, NOW())
      RETURNING id`,
      [input.userId, destAddr, input.beneficiaryLabel?.trim() || "USDT BEP-20 Beneficiary"]
    );
    const beneficiaryId = allowRes.rows[0]!.id;

    // 4. Limits, round-step validation & sanctions
    const settingsRes = await client.query<{
      setting_key: string;
      setting_value: Record<string, unknown>;
    }>(
      `SELECT setting_key, setting_value FROM public.platform_settings
       WHERE setting_key IN ('withdrawals.limits', 'compliance.jurisdictions')`
    );
    const limitsCfg = (settingsRes.rows.find((r) => r.setting_key === "withdrawals.limits")
      ?.setting_value ?? {}) as { dailyLimitUsdt?: string };
    const compCfg = (settingsRes.rows.find((r) => r.setting_key === "compliance.jurisdictions")
      ?.setting_value ?? {}) as { sanctionedAddresses?: string[] };

    const sanctioned = (compCfg.sanctionedAddresses ?? []).map((a) => a.toLowerCase());
    if (sanctioned.includes(destAddr.toLowerCase())) {
      throw new AppError(
        "Destination address failed sanctions screening.",
        403,
        "SANCTIONS_BLOCKED"
      );
    }

    const amount = d(input.amount);
    const minWithdraw = "10.00";
    const dailyLimit = limitsCfg.dailyLimitUsdt ?? "25000.00";
    if (lt(amount, minWithdraw)) {
      throw new AppError(`Minimum withdrawal is ${minWithdraw} USDT.`, 400, "BELOW_MIN_WITHDRAWAL");
    }
    if (!isAllowedWithdrawalAmount(amount.toString())) {
      throw new AppError(
        "Withdrawals must be in allowed steps: 10, 20 … 90, 100, 200 … 900, 1000, 2000 … 9000, 10000 and so on.",
        400,
        "INVALID_WITHDRAWAL_STEP"
      );
    }

    const fee = d(amount).mul(WITHDRAWAL_FEE_PERCENT).div(100);
    const netAmount = sub(amount, fee);

    const dailySumRes = await client.query<{ used: string }>(
      `SELECT COALESCE(SUM(amount), 0)::text AS used
       FROM public.crypto_withdrawals
       WHERE user_id = $1
         AND created_at > NOW() - INTERVAL '24 hours'
         AND status NOT IN ('Rejected', 'Failed')`,
      [input.userId]
    );
    if (gt(add(dailySumRes.rows[0]?.used ?? "0", amount), dailyLimit)) {
      throw new AppError(
        `Request exceeds 24-hour withdrawal limit of ${dailyLimit} USDT.`,
        400,
        "DAILY_LIMIT_EXCEEDED"
      );
    }

    // 5. Lock funds from ROI/Referral -> Restricted via double-entry ledger
    const sourceCategory =
      input.sourceWallet === "roi" ? "user_roi_wallet" : "user_referral_available";
    const sourceAcc = await getUserLedgerAccountId(client, input.userId, sourceCategory);
    const userRestrictedAcc = await getUserLedgerAccountId(client, input.userId, "user_restricted");

    await lockAndAdjustWallet(client, input.userId, "USDT", {
      roiDelta: input.sourceWallet === "roi" ? amount.negated() : undefined,
      referralDelta: input.sourceWallet === "referral" ? amount.negated() : undefined,
      restrictedDelta: amount,
    });

    const wRes = await client.query<{ id: string }>(
      `INSERT INTO public.crypto_withdrawals (
        user_id, currency, network, amount, fee_amount, net_amount,
        destination_address, allowlisted_address_id, mfa_verified_at,
        sanctions_check_status, risk_score, status, source_wallet, processed_at
      ) VALUES ($1, 'USDT', 'BEP20', $2, $3, $4, $5, $6, NOW(), 'clear', 10, 'Processing', $7, NOW())
      RETURNING id`,
      [
        input.userId,
        toDbNumeric(amount, 18),
        toDbNumeric(fee, 18),
        toDbNumeric(netAmount, 18),
        destAddr,
        beneficiaryId,
        input.sourceWallet,
      ]
    );
    const withdrawalId = wRes.rows[0]!.id;

    const holdTx = await postLedgerTransaction(client, {
      referenceId: `WD_HOLD:${withdrawalId}`,
      userId: input.userId,
      transactionType: "withdrawal_hold",
      amount,
      description: `Email-OTP verified ${input.sourceWallet.toUpperCase()} withdrawal reserved for automatic 2-hop BEP-20 payout (${withdrawalId})`,
      createdBy: input.userId,
      legs: [
        { accountId: sourceAcc, userId: input.userId, entryType: "DEBIT", amount },
        { accountId: userRestrictedAcc, userId: input.userId, entryType: "CREDIT", amount },
      ],
    });

    await client.query(
      `UPDATE public.crypto_withdrawals SET hold_ledger_transaction_id = $1 WHERE id = $2`,
      [holdTx.transactionId, withdrawalId]
    );

    const wdReqIns = await client.query<{ id: string }>(
      `INSERT INTO public.crypto_withdrawal_requests (
        withdrawal_id, user_id, network_code, token_symbol, amount, fee_amount, net_amount,
        destination_address, sanctions_status, risk_score, status, signing_status
      ) VALUES ($1, $2, 'BEP20', 'USDT', $3, $4, $5, $6, 'clear', 10, 'Processing', 'ready_for_signer')
      RETURNING id`,
      [
        withdrawalId,
        input.userId,
        toDbNumeric(amount, 18),
        toDbNumeric(fee, 18),
        toDbNumeric(netAmount, 18),
        destAddr,
      ]
    );

    // 6. Derive brand-new Unique BIP-44 Relay Wallet (m/44'/60'/0'/1/{index}) for immediate automatic 2-hop dispatch
    const payout = await createBep20WithdrawalPayoutRecord(client, {
      withdrawalId,
      userId: input.userId,
      destinationAddress: destAddr,
      amountUsdt: netAmount.toString(),
      initialWithdrawalStatus: "Processing",
    });

    await recordPaymentAuditLog(client, {
      withdrawalRequestId: wdReqIns.rows[0]!.id,
      actorUserId: input.userId,
      actorType: "user",
      eventType: "withdrawal.otp_verified_auto_dispatch",
      newStatus: "Processing",
      amount: toDbNumeric(amount, 18),
      details: {
        destinationAddress: destAddr,
        relayAddress: payout.relayAddress,
        relayDerivationPath: payout.relayDerivationPath,
      },
    });

    await dispatchNotification(client, {
      userId: input.userId,
      templateCode: "withdrawal_submitted",
      category: "withdrawal",
      variables: { amount: amount.toFixed(2), network: "BEP20" },
      fallbackTitle: "Automatic Withdrawal Initiated",
      fallbackMessage: `Your withdrawal of ${amount.toFixed(2)} USDT (BEP-20) to ${destAddr} has been verified and is being transferred automatically on BNB Smart Chain.`,
    });

    await recordAuditLog(client, {
      actorUserId: input.userId,
      actorRole: "user",
      eventType: "withdrawal.otp_verified_auto_submitted",
      resourceType: "crypto_withdrawal",
      resourceId: withdrawalId,
      details: {
        sourceWallet: input.sourceWallet,
        amount: amount.toString(),
        destinationAddress: destAddr,
        relayAddress: payout.relayAddress,
        status: "Processing",
      },
    });

    return {
      withdrawalId,
      status: "Processing",
      estimatedCreditWindow: "1–3 minutes",
      amount: amount.toString(),
      feeAmount: fee.toString(),
      netAmount: netAmount.toString(),
      destinationAddress: destAddr,
      holdLedgerTransactionId: holdTx.transactionId,
      payout,
    };
  });

  // Immediately execute the idempotent 2-hop BEP-20 transfer (Master -> Unique Relay -> Beneficiary)
  // without waiting for Super Admin permission. Protected by atomic DB lease (DISPATCH_IN_PROGRESS).
  if (!opts?.skipOnChainBroadcast) {
    const dispatched = await executeTwoHopBep20Withdrawal(created.withdrawalId);
    if (dispatched) {
      return {
        ...created,
        status: dispatched.withdrawalStatus,
        payout: dispatched,
      };
    }
  }

  return created;
}
