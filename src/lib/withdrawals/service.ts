import { withSystemContext } from "@/lib/db/pool";
import { decryptSensitive } from "@/lib/auth/crypto";
import { verifyTotpCode } from "@/lib/auth/totp";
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

export async function addAllowlistedWithdrawalAddress(input: {
  userId: string;
  network: "BEP20" | "TRC20";
  address: string;
  label: string;
  totpCode?: string;
}) {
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
      setting_value: { newAllowlistCoolingOffHours?: number; requireMfa?: boolean };
    }>(`SELECT setting_value FROM public.platform_settings WHERE setting_key = 'withdrawals.limits'`);
    const requireMfa = limitsRes.rows[0]?.setting_value?.requireMfa ?? true;

    if (requireMfa) {
      const userRes = await client.query<{
        mfa_enabled: boolean;
        mfa_secret_encrypted: string | null;
      }>(`SELECT mfa_enabled, mfa_secret_encrypted FROM public.users WHERE id = $1`, [
        input.userId,
      ]);
      const u = userRes.rows[0];
      if (!u || !u.mfa_enabled || !u.mfa_secret_encrypted) {
        throw new AppError(
          "Two-factor authentication (TOTP) must be enabled before allowlisting withdrawal addresses.",
          403,
          "MFA_REQUIRED"
        );
      }

      const secret = decryptSensitive(u.mfa_secret_encrypted);
      if (!verifyTotpCode(secret, input.totpCode ?? "")) {
        throw new AppError("Invalid 2FA code.", 401, "INVALID_TOTP_CODE");
      }
    }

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
  const destAddr = input.destinationAddress.trim();
  if (!isValidNetworkAddress(input.network, destAddr)) {
    throw new AppError(
      `Invalid ${input.network} destination address.`,
      400,
      "INVALID_WALLET_ADDRESS"
    );
  }

  return withSystemContext(async (client) => {
    // 1. User KYC + MFA + status + jurisdiction checks
    const userRes = await client.query<{
      status: string;
      email_verified: boolean;
      mfa_enabled: boolean;
      mfa_secret_encrypted: string | null;
      kyc_status: string;
      jurisdiction_status: string;
      withdrawal_cooling_off_until: Date | null;
    }>(
      `SELECT u.status, u.email_verified, u.mfa_enabled, u.mfa_secret_encrypted,
              p.kyc_status, p.jurisdiction_status, p.withdrawal_cooling_off_until
       FROM public.users u
       JOIN public.user_profiles p ON p.user_id = u.id
       WHERE u.id = $1`,
      [input.userId]
    );
    const u = userRes.rows[0];
    if (!u) throw new AppError("User not found.", 404, "USER_NOT_FOUND");
    if (u.status !== "active" || !u.email_verified) {
      throw new AppError("Account must be active and email-verified.", 403, "ACCOUNT_INACTIVE");
    }
    if (u.jurisdiction_status !== "allowed") {
      throw new AppError("Withdrawals blocked under jurisdictional policy.", 403, "JURISDICTION_RESTRICTED");
    }
    const limitsRes = await client.query<{
      setting_value: {
        requireKycVerified?: boolean;
        requireMfa?: boolean;
      };
    }>(`SELECT setting_value FROM public.platform_settings WHERE setting_key = 'withdrawals.limits'`);
    const requireKyc = limitsRes.rows[0]?.setting_value?.requireKycVerified ?? true;
    const requireMfa = limitsRes.rows[0]?.setting_value?.requireMfa ?? true;
    if (requireKyc && u.kyc_status !== "verified") {
      throw new AppError("KYC identity verification must be approved before withdrawing.", 403, "KYC_REQUIRED");
    }
    if (requireMfa) {
      if (!u.mfa_enabled || !u.mfa_secret_encrypted) {
        throw new AppError("Two-factor authentication must be enabled to withdraw.", 403, "MFA_REQUIRED");
      }
      const secret = decryptSensitive(u.mfa_secret_encrypted);
      if (!verifyTotpCode(secret, input.totpCode ?? "")) {
        throw new AppError("Invalid two-factor authentication code.", 401, "INVALID_TOTP_CODE");
      }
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
        "Destination address must be allowlisted via 2FA before requesting a withdrawal.",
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
    const minWithdraw = limitsCfg.minWithdrawalUsdt ?? "20.00";
    const dailyLimit = limitsCfg.dailyLimitUsdt ?? "25000.00";
    const reviewThreshold = limitsCfg.singleTxReviewThresholdUsdt ?? "5000.00";
    const fee = d(limitsCfg.networkFeeUsdt?.[input.network] ?? (input.network === "BEP20" ? "1.00" : "2.00"));

    if (lt(amount, minWithdraw)) {
      throw new AppError(`Minimum withdrawal is ${minWithdraw} USDT.`, 400, "BELOW_MIN_WITHDRAWAL");
    }
    const netAmount = sub(amount, fee);
    if (!gt(netAmount, 0)) {
      throw new AppError("Withdrawal amount must exceed network fee.", 400, "AMOUNT_BELOW_FEE");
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

    // 5. Lock source wallet balance (available, ROI, or referral) -> restricted balance via double-entry ledger!
    const sourceWallet = input.sourceWallet ?? "available";
    const sourceCategory =
      sourceWallet === "roi"
        ? "user_roi_wallet"
        : sourceWallet === "referral"
        ? "user_referral_available"
        : "user_available";
    const sourceAcc = await getUserLedgerAccountId(client, input.userId, sourceCategory);
    const userRestrictedAcc = await getUserLedgerAccountId(client, input.userId, "user_restricted");

    await lockAndAdjustWallet(client, input.userId, "USDT", {
      availableDelta: sourceWallet === "available" ? amount.negated() : undefined,
      roiDelta: sourceWallet === "roi" ? amount.negated() : undefined,
      referralDelta: sourceWallet === "referral" ? amount.negated() : undefined,
      restrictedDelta: amount,
    });

    const wRes = await client.query<{ id: string }>(
      `INSERT INTO public.crypto_withdrawals (
        user_id, currency, network, amount, fee_amount, net_amount,
        destination_address, allowlisted_address_id, mfa_verified_at,
        sanctions_check_status, risk_score, status
      ) VALUES ($1, 'USDT', $2, $3, $4, $5, $6, $7, NOW(), 'clear', $8, $9)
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
    }>(
      `SELECT id, user_id, network, amount::text, status
       FROM public.crypto_withdrawals WHERE id = $1 FOR UPDATE`,
      [input.withdrawalId]
    );
    const wd = res.rows[0];
    if (!wd) throw new AppError("Withdrawal not found.", 404, "WITHDRAWAL_NOT_FOUND");
    if (wd.status !== "Pending" && wd.status !== "Under Review") {
      throw new AppError(`Cannot review withdrawal in status ${wd.status}.`, 400, "INVALID_STATE");
    }

    const amount = d(wd.amount);

    if (input.decision === "reject") {
      const userRestrictedAcc = await getUserLedgerAccountId(client, wd.user_id, "user_restricted");
      const userAvailAcc = await getUserLedgerAccountId(client, wd.user_id, "user_available");

      await lockAndAdjustWallet(client, wd.user_id, "USDT", {
        restrictedDelta: amount.negated(),
        availableDelta: amount,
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
      fallbackTitle: "Withdrawal Approved",
      fallbackMessage: `Your withdrawal of ${amount.toString()} USDT has been approved and queued for payout settlement.`,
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
