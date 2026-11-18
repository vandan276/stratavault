import { withSystemContext, withUserContext } from "@/lib/db/pool";
import { getEnv } from "@/lib/env";
import { d, gt, pctOf, sumDecimals, toDbNumeric } from "@/lib/math/decimal";
import {
  assertPoolHasSufficientFunds,
  getUserLedgerAccountId,
  lockAndAdjustWallet,
  postLedgerTransaction,
} from "@/lib/ledger/engine";
import { recordAdminAction } from "@/lib/audit/logger";
import { dispatchNotification } from "@/lib/notifications/service";
import { AppError } from "@/lib/security/http";

export async function configureReferralLevelGovernance(input: {
  level: number;
  approvedPercentage: string;
  isActive: boolean;
  legalApprovalRef?: string;
  fundingSourceDescription?: string;
  adminUserId: string;
}) {
  if (input.level < 1 || input.level > 7) {
    throw new AppError("Referral level must be between 1 and 7.", 400, "INVALID_LEVEL");
  }

  return withSystemContext(async (client) => {
    const existingRes = await client.query<{
      legal_approved: boolean;
      funding_source_verified: boolean;
    }>(`SELECT legal_approved, funding_source_verified FROM public.referral_levels WHERE level = $1`, [
      input.level,
    ]);
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new AppError("Referral level record not found.", 404, "LEVEL_NOT_FOUND");
    }

    const legalOk = Boolean(input.legalApprovalRef) || existing.legal_approved;
    const fundingOk = Boolean(input.fundingSourceDescription) || existing.funding_source_verified;

    if (input.isActive && (!legalOk || !fundingOk)) {
      throw new AppError(
        "Referral level cannot be activated without signed legal approval reference and verified independent revenue funding source attestation.",
        409,
        "REFERRAL_APPROVAL_GATE_UNMET"
      );
    }

    await client.query(
      `UPDATE public.referral_levels
       SET approved_percentage = $1,
           is_active = $2,
           legal_approved = $3,
           legal_approval_ref = COALESCE($4, legal_approval_ref),
           funding_source_verified = $5,
           funding_source_description = COALESCE($6, funding_source_description),
           updated_by = $7
       WHERE level = $8`,
      [
        toDbNumeric(input.approvedPercentage, 4),
        input.isActive,
        legalOk,
        input.legalApprovalRef ?? null,
        fundingOk,
        input.fundingSourceDescription ?? null,
        input.adminUserId,
        input.level,
      ]
    );

    await recordAdminAction(client, {
      adminUserId: input.adminUserId,
      actionType: "referral_level_updated",
      targetType: "referral_level",
      targetId: String(input.level),
      newState: {
        approvedPercentage: input.approvedPercentage,
        isActive: input.isActive,
      },
    });

    return { level: input.level, isActive: input.isActive };
  });
}

/**
 * Accrues pending referral rewards ONLY for verified platform revenue events
 * (never for user recruitment or from user principal/deposits).
 */
export async function accrueReferralRewardsForRevenueEvent(input: {
  sourceUserId: string;
  activityReferenceId: string;
  activityType: "approved_platform_fee_share" | "approved_revenue_distribution_share";
  eligibleRevenueAmount: string;
  fundingSourceReference: string;
  adminUserId: string;
}) {
  const baseAmt = d(input.eligibleRevenueAmount);
  if (!gt(baseAmt, 0)) {
    throw new AppError("Eligible activity amount must be positive.", 400, "INVALID_AMOUNT");
  }

  return withSystemContext(async (client) => {
    const activeLevelsRes = await client.query<{
      level: number;
      approved_percentage: string;
    }>(
      `SELECT level, approved_percentage::text
       FROM public.referral_levels
       WHERE is_active = TRUE
         AND legal_approved = TRUE
         AND funding_source_verified = TRUE
         AND approved_percentage > 0
       ORDER BY level ASC`
    );

    if (activeLevelsRes.rows.length === 0) {
      return { accruedCount: 0, reason: "No referral levels are legally approved and active." };
    }

    const rateByLevel = new Map<number, string>();
    for (const r of activeLevelsRes.rows) {
      rateByLevel.set(r.level, r.approved_percentage);
    }

    const ancestorsRes = await client.query<{
      referral_id: string;
      ancestor_user_id: string;
      level: number;
    }>(
      `SELECT id AS referral_id, ancestor_user_id, level
       FROM public.referrals
       WHERE descendant_user_id = $1 AND status = 'active'
       ORDER BY level ASC`,
      [input.sourceUserId]
    );

    const { accountId: poolAccId } = await assertPoolHasSufficientFunds(
      client,
      "platform_referral_funding_pool",
      "0.000001"
    );

    const createdIds: string[] = [];
    for (const anc of ancestorsRes.rows) {
      const rate = rateByLevel.get(anc.level);
      if (!rate) continue;
      const rewardAmount = pctOf(baseAmt, rate);
      if (!gt(rewardAmount, 0)) continue;

      const ins = await client.query<{ id: string }>(
        `INSERT INTO public.referral_rewards (
          beneficiary_user_id, source_user_id, referral_id, level,
          activity_reference_id, activity_type, funding_source_account_id,
          funding_source_reference, base_eligible_amount, reward_rate_percent,
          reward_amount, currency, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'USDT', 'pending')
        RETURNING id`,
        [
          anc.ancestor_user_id,
          input.sourceUserId,
          anc.referral_id,
          anc.level,
          input.activityReferenceId,
          input.activityType,
          poolAccId,
          input.fundingSourceReference,
          toDbNumeric(baseAmt, 18),
          rate,
          toDbNumeric(rewardAmount, 18),
        ]
      );
      createdIds.push(ins.rows[0]!.id);
    }

    return { accruedCount: createdIds.length, rewardIds: createdIds };
  });
}

export async function approveAndCreditReferralReward(input: {
  rewardId: string;
  adminUserId: string;
  decision: "approve_and_credit" | "suspend";
  reason?: string;
}) {
  return withSystemContext(async (client) => {
    const rwRes = await client.query<{
      id: string;
      beneficiary_user_id: string;
      reward_amount: string;
      status: string;
      funding_source_reference: string;
    }>(
      `SELECT id, beneficiary_user_id, reward_amount::text, status, funding_source_reference
       FROM public.referral_rewards WHERE id = $1 FOR UPDATE`,
      [input.rewardId]
    );
    const rw = rwRes.rows[0];
    if (!rw) throw new AppError("Referral reward not found.", 404, "REWARD_NOT_FOUND");
    if (rw.status !== "pending") {
      throw new AppError("Referral reward is no longer pending.", 400, "INVALID_STATE");
    }

    if (input.decision === "suspend") {
      await client.query(
        `UPDATE public.referral_rewards
         SET status = 'suspended', reviewed_by = $1, reviewed_at = NOW()
         WHERE id = $2`,
        [input.adminUserId, rw.id]
      );
      await recordAdminAction(client, {
        adminUserId: input.adminUserId,
        actionType: "referral_reward_suspended",
        targetType: "referral_reward",
        targetId: rw.id,
        reason: input.reason ?? "Suspended during compliance review",
      });
      return { rewardId: rw.id, status: "suspended" };
    }

    const amount = d(rw.reward_amount);
    const { accountId: poolAccId } = await assertPoolHasSufficientFunds(
      client,
      "platform_referral_funding_pool",
      amount
    );
    const userRefWalletAcc = await getUserLedgerAccountId(
      client,
      rw.beneficiary_user_id,
      "user_referral_available"
    );

    const tx = await postLedgerTransaction(client, {
      referenceId: `REF_PAYOUT:${rw.id}`,
      userId: rw.beneficiary_user_id,
      transactionType: "referral_payout",
      amount,
      description: `Verified referral reward payout to Referral Wallet (${rw.funding_source_reference})`,
      createdBy: input.adminUserId,
      legs: [
        { accountId: poolAccId, entryType: "DEBIT", amount },
        { accountId: userRefWalletAcc, userId: rw.beneficiary_user_id, entryType: "CREDIT", amount },
      ],
    });

    if (!tx.idempotentHit) {
      await lockAndAdjustWallet(client, rw.beneficiary_user_id, "USDT", {
        referralDelta: amount,
      });
    }

    await client.query(
      `UPDATE public.referral_rewards
       SET status = 'credited', ledger_transaction_id = $1, reviewed_by = $2, reviewed_at = NOW()
       WHERE id = $3`,
      [tx.transactionId, input.adminUserId, rw.id]
    );

    await dispatchNotification(client, {
      userId: rw.beneficiary_user_id,
      templateCode: "referral_reward_approved",
      category: "referral",
      variables: { amount: amount.toFixed(2) },
      fallbackTitle: "Referral Reward Credited",
      fallbackMessage: `An approved referral reward of ${amount.toString()} USDT has been credited.`,
    });

    await recordAdminAction(client, {
      adminUserId: input.adminUserId,
      actionType: "referral_reward_credited",
      targetType: "referral_reward",
      targetId: rw.id,
    });

    return { rewardId: rw.id, status: "credited", ledgerTransactionId: tx.transactionId };
  });
}

/**
 * Privacy-scoped 7-level referral dashboard: downstream PII (emails, phone numbers,
 * real names) is NEVER returned to ancestor referrers.
 */
export async function getUserReferralDashboard(userId: string) {
  const env = getEnv();
  return withUserContext(userId, "user", async (client) => {
    const codeRes = await client.query<{ code: string }>(
      `SELECT code FROM public.referral_codes WHERE user_id = $1`,
      [userId]
    );
    const code = codeRes.rows[0]?.code ?? "";

    const treeRes = await client.query<{
      id: string;
      level: number;
      descendant_code: string | null;
      status: string;
      kyc_verified: boolean;
      joined_at: string;
    }>(
      `SELECT
        r.id,
        r.level,
        rc.code AS descendant_code,
        r.status,
        (p.kyc_status = 'verified') AS kyc_verified,
        r.created_at::text AS joined_at
       FROM public.referrals r
       LEFT JOIN public.referral_codes rc ON rc.user_id = r.descendant_user_id
       LEFT JOIN public.user_profiles p ON p.user_id = r.descendant_user_id
       WHERE r.ancestor_user_id = $1
       ORDER BY r.level ASC, r.created_at DESC`,
      [userId]
    );

    const levelsRes = await client.query<{
      level: number;
      proposed_percentage: string;
      approved_percentage: string;
      is_active: boolean;
      eligibility_rule: string;
    }>(
      `SELECT level, proposed_percentage::text, approved_percentage::text,
              is_active, eligibility_rule
       FROM public.referral_levels
       ORDER BY level ASC`
    );

    const rewardsRes = await client.query<{
      id: string;
      level: number;
      activity_type: string;
      funding_source_reference: string;
      reward_rate_percent: string;
      reward_amount: string;
      status: string;
      created_at: string;
    }>(
      `SELECT id, level, activity_type, funding_source_reference,
              reward_rate_percent::text, reward_amount::text, status, created_at::text
       FROM public.referral_rewards
       WHERE beneficiary_user_id = $1
       ORDER BY created_at DESC
       LIMIT 100`,
      [userId]
    );

    const directReferrals = treeRes.rows.filter((r) => r.level === 1).length;
    const totalNetworkMembers = treeRes.rows.length;

    const approvedRewards = sumDecimals(
      rewardsRes.rows
        .filter((r) => r.status === "approved" || r.status === "credited")
        .map((r) => r.reward_amount)
    );
    const pendingRewards = sumDecimals(
      rewardsRes.rows.filter((r) => r.status === "pending").map((r) => r.reward_amount)
    );
    const reversedRewards = sumDecimals(
      rewardsRes.rows
        .filter((r) => r.status === "reversed" || r.status === "suspended")
        .map((r) => r.reward_amount)
    );

    const levelSummary = Array.from({ length: 7 }, (_, i) => {
      const level = i + 1;
      const cfg = levelsRes.rows.find((l) => l.level === level);
      const membersAtLevel = treeRes.rows.filter((m) => m.level === level);
      const levelRewards = sumDecimals(
        rewardsRes.rows
          .filter((rw) => rw.level === level && (rw.status === "credited" || rw.status === "approved"))
          .map((rw) => rw.reward_amount)
      );
      return {
        level,
        isActive: cfg?.is_active ?? false,
        approvedPercentage: cfg?.approved_percentage ?? "0",
        memberCount: membersAtLevel.length,
        verifiedMemberCount: membersAtLevel.filter((m) => m.kyc_verified).length,
        approvedRewardsTotal: levelRewards.toFixed(2),
      };
    });

    return {
      referralCode: code,
      referralUrl: code ? `${env.NEXT_PUBLIC_APP_URL}/register?ref=${code}` : "",
      directReferrals,
      totalNetworkMembers,
      approvedRewardsTotal: approvedRewards.toFixed(2),
      pendingRewardsTotal: pendingRewards.toFixed(2),
      reversedRewardsTotal: reversedRewards.toFixed(2),
      programActive: levelsRes.rows.some((l) => l.is_active),
      levelSummary,
      // Anonymized tree nodes only (no email/phone/name PII)
      treeNodes: treeRes.rows.map((row) => ({
        id: row.id,
        level: row.level,
        memberIdentifier: row.descendant_code ?? "SV-MEMBER",
        status: row.status,
        kycVerified: row.kyc_verified,
        joinedAt: row.joined_at,
      })),
      rewardsHistory: rewardsRes.rows,
    };
  });
}
