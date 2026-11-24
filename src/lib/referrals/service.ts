import { withSystemContext, withUserContext } from "@/lib/db/pool";
import { getEnv } from "@/lib/env";
import { d, sumDecimals, toDbNumeric } from "@/lib/math/decimal";
import {
  assertPoolHasSufficientFunds,
  getUserLedgerAccountId,
  lockAndAdjustWallet,
  postLedgerTransaction,
} from "@/lib/ledger/engine";
import { recordAdminAction } from "@/lib/audit/logger";
import { dispatchNotification } from "@/lib/notifications/service";
import { AppError } from "@/lib/security/http";
import {
  evaluateRewardEligibility,
  getActiveMatchingRule,
  hasUserDepositedOrInvested,
  recalculateUserMatchingQualification,
  recordEligibleReferralActivity,
  type LevelMatchingBreakdown,
  type MatchingQualificationStatus,
} from "@/lib/referrals/matching";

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
 * Accrues referral rewards ONLY for verified platform revenue events
 * (never for user recruitment or from user principal/deposits).
 * Integrates with referral_activity, matching qualification recalculation,
 * deduplication, and per-reward eligibility evaluation.
 */
export async function accrueReferralRewardsForRevenueEvent(input: {
  sourceUserId: string;
  activityReferenceId: string;
  activityType:
    | "approved_platform_fee_share"
    | "approved_revenue_distribution_share"
    | "approved_service_revenue"
    | "verified_product_revenue";
  eligibleRevenueAmount: string;
  fundingSourceReference: string;
  adminUserId: string;
}) {
  return recordEligibleReferralActivity({
    sourceUserId: input.sourceUserId,
    activityReferenceId: input.activityReferenceId,
    activityType: input.activityType,
    eligibleRevenueAmount: input.eligibleRevenueAmount,
    fundingSourceReference: input.fundingSourceReference,
    adminUserId: input.adminUserId,
  });
}

export async function approveAndCreditReferralReward(input: {
  rewardId: string;
  adminUserId: string;
  decision: "approve_and_credit" | "reject" | "reverse" | "suspend";
  reason?: string;
}) {
  return withSystemContext(async (client) => {
    const rwRes = await client.query<{
      id: string;
      beneficiary_user_id: string;
      level: number;
      reward_amount: string;
      status: string;
      matching_status: MatchingQualificationStatus;
      funding_source_reference: string;
      ledger_transaction_id: string | null;
    }>(
      `SELECT id, beneficiary_user_id, level, reward_amount::text, status,
              matching_status, funding_source_reference, ledger_transaction_id
       FROM public.referral_rewards WHERE id = $1 FOR UPDATE`,
      [input.rewardId]
    );
    const rw = rwRes.rows[0];
    if (!rw) throw new AppError("Referral reward not found.", 404, "REWARD_NOT_FOUND");

    if (input.decision === "suspend") {
      if (rw.status === "credited" || rw.status === "reversed" || rw.status === "rejected") {
        throw new AppError("Finalized referral reward cannot be suspended.", 400, "INVALID_STATE");
      }
      await client.query(
        `UPDATE public.referral_rewards
         SET status = 'suspended', reviewed_by = $1, reviewed_at = NOW()
         WHERE id = $2`,
        [input.adminUserId, rw.id]
      );
      await client.query(
        `INSERT INTO public.referral_reward_approvals (
          reward_id, beneficiary_user_id, decision, previous_status, new_status,
          amount, funding_source_reference, matching_status_at_decision, decided_by, reason
        ) VALUES ($1, $2, 'suspended', $3, 'suspended', $4, $5, $6, $7, $8)`,
        [
          rw.id,
          rw.beneficiary_user_id,
          rw.status,
          toDbNumeric(rw.reward_amount, 18),
          rw.funding_source_reference,
          rw.matching_status,
          input.adminUserId,
          input.reason ?? "Suspended during compliance review",
        ]
      );
      await recalculateUserMatchingQualification(client, rw.beneficiary_user_id, {
        recordHistory: false,
      });
      await recordAdminAction(client, {
        adminUserId: input.adminUserId,
        actionType: "referral_reward_suspended",
        targetType: "referral_reward",
        targetId: rw.id,
        reason: input.reason ?? "Suspended during compliance review",
      });
      return { rewardId: rw.id, status: "suspended" };
    }

    if (input.decision === "reject") {
      if (!["pending", "unqualified", "suspended"].includes(rw.status)) {
        throw new AppError("Only pending, unqualified, or suspended rewards can be rejected.", 400, "INVALID_STATE");
      }
      const rejectionReason = input.reason ?? "Rejected during commission compliance review";
      await client.query(
        `UPDATE public.referral_rewards
         SET status = 'rejected', rejection_reason = $1, reviewed_by = $2, reviewed_at = NOW()
         WHERE id = $3`,
        [rejectionReason, input.adminUserId, rw.id]
      );
      await client.query(
        `INSERT INTO public.referral_reward_approvals (
          reward_id, beneficiary_user_id, decision, previous_status, new_status,
          amount, funding_source_reference, matching_status_at_decision, decided_by, reason
        ) VALUES ($1, $2, 'rejected', $3, 'rejected', $4, $5, $6, $7, $8)`,
        [
          rw.id,
          rw.beneficiary_user_id,
          rw.status,
          toDbNumeric(rw.reward_amount, 18),
          rw.funding_source_reference,
          rw.matching_status,
          input.adminUserId,
          rejectionReason,
        ]
      );
      await recalculateUserMatchingQualification(client, rw.beneficiary_user_id, {
        recordHistory: false,
      });
      await recordAdminAction(client, {
        adminUserId: input.adminUserId,
        actionType: "referral_reward_rejected",
        targetType: "referral_reward",
        targetId: rw.id,
        reason: rejectionReason,
      });
      return { rewardId: rw.id, status: "rejected" };
    }

    if (input.decision === "reverse") {
      if (rw.status === "reversed") {
        throw new AppError("Referral reward is already reversed.", 400, "INVALID_STATE");
      }
      const reversalReason = input.reason ?? "Reversed by administrative audit review";
      let reversalTxId: string | null = null;

      if (rw.status === "credited") {
        const amount = d(rw.reward_amount);
        const poolRes = await client.query<{ id: string }>(
          `SELECT id FROM public.ledger_accounts
           WHERE account_category = 'platform_referral_funding_pool' AND is_system = TRUE
           LIMIT 1`
        );
        const poolAccId = poolRes.rows[0]!.id;
        const userRefAcc = await getUserLedgerAccountId(
          client,
          rw.beneficiary_user_id,
          "user_referral_available"
        );
        const revTx = await postLedgerTransaction(client, {
          referenceId: `REF_REVERSAL:${rw.id}`,
          userId: rw.beneficiary_user_id,
          transactionType: "reversal",
          amount,
          description: `Referral reward reversal (${reversalReason})`,
          reversalOfTransactionId: rw.ledger_transaction_id,
          createdBy: input.adminUserId,
          legs: [
            { accountId: userRefAcc, userId: rw.beneficiary_user_id, entryType: "DEBIT", amount },
            { accountId: poolAccId, entryType: "CREDIT", amount },
          ],
        });
        reversalTxId = revTx.transactionId;
        if (!revTx.idempotentHit) {
          await lockAndAdjustWallet(client, rw.beneficiary_user_id, "USDT", {
            referralDelta: amount.neg(),
          });
        }
      }

      await client.query(
        `UPDATE public.referral_rewards
         SET status = 'reversed', reversal_reason = $1, reviewed_by = $2, reviewed_at = NOW()
         WHERE id = $3`,
        [reversalReason, input.adminUserId, rw.id]
      );
      await client.query(
        `INSERT INTO public.referral_reward_approvals (
          reward_id, beneficiary_user_id, decision, previous_status, new_status,
          amount, funding_source_reference, matching_status_at_decision,
          ledger_transaction_id, decided_by, reason
        ) VALUES ($1, $2, 'reversed', $3, 'reversed', $4, $5, $6, $7, $8, $9)`,
        [
          rw.id,
          rw.beneficiary_user_id,
          rw.status,
          toDbNumeric(rw.reward_amount, 18),
          rw.funding_source_reference,
          rw.matching_status,
          reversalTxId,
          input.adminUserId,
          reversalReason,
        ]
      );
      await recalculateUserMatchingQualification(client, rw.beneficiary_user_id, {
        recordHistory: false,
      });
      await recordAdminAction(client, {
        adminUserId: input.adminUserId,
        actionType: "referral_reward_reversed",
        targetType: "referral_reward",
        targetId: rw.id,
        reason: reversalReason,
      });
      return { rewardId: rw.id, status: "reversed", reversalLedgerTransactionId: reversalTxId };
    }

    // decision === "approve_and_credit"
    if (rw.status !== "pending" && rw.status !== "unqualified") {
      throw new AppError("Referral reward is no longer open for approval.", 400, "INVALID_STATE");
    }

    // Refresh matching qualification & evaluate all 4 eligibility pillars before payout
    await recalculateUserMatchingQualification(client, rw.beneficiary_user_id, {
      recordHistory: false,
    });
    const eligibility = await evaluateRewardEligibility(client, rw.id);
    if (!eligibility.isEligibleForPayout) {
      throw new AppError(
        `Reward cannot be approved and credited: ${eligibility.reasons.join(" ")}`,
        409,
        "REWARD_ELIGIBILITY_UNMET",
        { reasons: eligibility.reasons, matchingStatus: eligibility.matchingStatus }
      );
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

    await client.query(
      `INSERT INTO public.referral_reward_approvals (
        reward_id, beneficiary_user_id, decision, previous_status, new_status,
        amount, funding_source_reference, matching_status_at_decision,
        ledger_transaction_id, decided_by, reason
      ) VALUES ($1, $2, 'credited', $3, 'credited', $4, $5, $6, $7, $8, $9)`,
      [
        rw.id,
        rw.beneficiary_user_id,
        rw.status,
        toDbNumeric(rw.reward_amount, 18),
        rw.funding_source_reference,
        eligibility.matchingStatus,
        tx.transactionId,
        input.adminUserId,
        input.reason ?? "Approved after matching, funding source, compliance, and limit checks",
      ]
    );

    await recalculateUserMatchingQualification(client, rw.beneficiary_user_id, {
      recordHistory: false,
    });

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
 * Privacy-scoped 7-level Referral & Matching dashboard for authenticated users:
 * Users can ONLY see their own authorized referral network, and downstream PII
 * (emails, phone numbers, real names) is NEVER returned to ancestor referrers.
 */
export async function getUserReferralDashboard(userId: string) {
  const env = getEnv();

  // Ensure matching progress snapshot is calculated up to date & check deposit/investment eligibility
  const hasDepositedOrInvested = await withSystemContext(async (sysClient) => {
    await recalculateUserMatchingQualification(sysClient, userId, {
      recordHistory: false,
    });
    return hasUserDepositedOrInvested(sysClient, userId);
  });

  return withUserContext(userId, "user", async (client) => {
    const rule = await getActiveMatchingRule(client);

    const codeRes = await client.query<{ code: string }>(
      `SELECT code FROM public.referral_codes WHERE user_id = $1`,
      [userId]
    );
    const code = codeRes.rows[0]?.code ?? "";

    const progressRes = await client.query<{
      policy_mode: "cumulative" | "per_level";
      total_direct_referrals: number;
      eligible_direct_referral_count: number;
      total_downline_members: number;
      eligible_downline_activity_count: number;
      matching_requirement: number;
      additional_referrals_required: number;
      matching_qualification_status: MatchingQualificationStatus;
      approved_reward_amount: string;
      pending_reward_amount: string;
      unqualified_reward_amount: string;
      level_breakdown: LevelMatchingBreakdown[];
      last_calculated_at: string;
    }>(
      `SELECT
         policy_mode, total_direct_referrals, eligible_direct_referral_count,
         total_downline_members, eligible_downline_activity_count,
         matching_requirement, additional_referrals_required,
         matching_qualification_status,
         approved_reward_amount::text, pending_reward_amount::text,
         unqualified_reward_amount::text, level_breakdown,
         last_calculated_at::text
       FROM public.referral_matching_progress
       WHERE user_id = $1`,
      [userId]
    );
    const mp = progressRes.rows[0];

    // Anonymized L1-L7 referral tree nodes strictly scoped to ancestor_user_id = userId
    const treeRes = await client.query<{
      id: string;
      descendant_user_id: string;
      level: number;
      descendant_code: string | null;
      direct_branch_code: string | null;
      status: string;
      kyc_verified: boolean;
      joined_at: string;
    }>(
      `SELECT
        c.descendant_user_id::text AS id,
        c.descendant_user_id,
        c.depth AS level,
        rc.code AS descendant_code,
        brc.code AS direct_branch_code,
        COALESCE(r.status, 'active') AS status,
        (p.kyc_status = 'verified') AS kyc_verified,
        c.created_at::text AS joined_at
       FROM public.referral_closure c
       LEFT JOIN public.referrals r
         ON r.ancestor_user_id = c.ancestor_user_id
        AND r.descendant_user_id = c.descendant_user_id
       LEFT JOIN public.referral_codes rc ON rc.user_id = c.descendant_user_id
       LEFT JOIN public.referral_codes brc ON brc.user_id = c.direct_branch_user_id
       LEFT JOIN public.user_profiles p ON p.user_id = c.descendant_user_id
       WHERE c.ancestor_user_id = $1
         AND c.depth BETWEEN 1 AND 7
       ORDER BY c.depth ASC, c.created_at DESC
       LIMIT 300`,
      [userId]
    );

    // Anonymized direct referrals summary (L1)
    const directRes = await client.query<{
      descendant_user_id: string;
      member_code: string | null;
      kyc_verified: boolean;
      joined_at: string;
      branch_members: number;
      branch_activity_count: number;
    }>(
      `SELECT
         c.descendant_user_id,
         rc.code AS member_code,
         (p.kyc_status = 'verified') AS kyc_verified,
         c.created_at::text AS joined_at,
         (
           SELECT COUNT(*)::int FROM public.referral_closure sub
           WHERE sub.ancestor_user_id = $1
             AND sub.direct_branch_user_id = c.descendant_user_id
             AND sub.depth >= 2
         ) AS branch_members,
         (
           SELECT COUNT(*)::int FROM public.referral_activity ra
           JOIN public.referral_closure sub
             ON sub.descendant_user_id = ra.user_id
            AND sub.ancestor_user_id = $1
            AND sub.direct_branch_user_id = c.descendant_user_id
           WHERE ra.status = 'eligible' AND ra.is_revenue_backed = TRUE
         ) AS branch_activity_count
       FROM public.referral_closure c
       LEFT JOIN public.referral_codes rc ON rc.user_id = c.descendant_user_id
       LEFT JOIN public.user_profiles p ON p.user_id = c.descendant_user_id
       WHERE c.ancestor_user_id = $1
         AND c.depth = 1
       ORDER BY c.created_at DESC
       LIMIT 100`,
      [userId]
    );

    // Anonymized downline activity feed (L1..L7)
    const activityRes = await client.query<{
      id: string;
      level: number;
      member_code: string | null;
      activity_reference_id: string;
      activity_type: string;
      eligible_amount: string;
      status: string;
      created_at: string;
    }>(
      `SELECT
         ra.id,
         c.depth AS level,
         rc.code AS member_code,
         ra.activity_reference_id,
         ra.activity_type,
         ra.eligible_amount::text,
         ra.status,
         ra.created_at::text
       FROM public.referral_activity ra
       JOIN public.referral_closure c
         ON c.descendant_user_id = ra.user_id
        AND c.ancestor_user_id = $1
        AND c.depth BETWEEN 1 AND 7
       LEFT JOIN public.referral_codes rc ON rc.user_id = ra.user_id
       ORDER BY ra.created_at DESC
       LIMIT 100`,
      [userId]
    );

    // User's own qualification recalculation history
    const qualHistoryRes = await client.query<{
      id: string;
      policy_mode: string;
      eligible_downline_activity_count: number;
      eligible_direct_referral_count: number;
      matching_requirement: number;
      additional_referrals_required: number;
      previous_status: string | null;
      qualification_status: MatchingQualificationStatus;
      trigger_event: string;
      created_at: string;
    }>(
      `SELECT
         id, policy_mode, eligible_downline_activity_count,
         eligible_direct_referral_count, matching_requirement,
         additional_referrals_required, previous_status,
         qualification_status, trigger_event, created_at::text
       FROM public.referral_qualifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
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
      activity_reference_id: string;
      activity_type: string;
      funding_source_reference: string;
      reward_rate_percent: string;
      proposed_amount: string;
      reward_amount: string;
      status: string;
      matching_requirement: number;
      matching_direct_count: number;
      matching_status: MatchingQualificationStatus;
      policy_mode: string;
      is_eligible_for_payout: boolean | null;
      ineligibility_reasons: string[] | null;
      created_at: string;
    }>(
      `SELECT
         r.id, r.level, r.activity_reference_id, r.activity_type,
         r.funding_source_reference, r.reward_rate_percent::text,
         r.proposed_amount::text, r.reward_amount::text, r.status,
         r.matching_requirement, r.matching_direct_count, r.matching_status,
         r.policy_mode, el.is_eligible_for_payout, el.ineligibility_reasons,
         r.created_at::text
       FROM public.referral_rewards r
       LEFT JOIN public.referral_reward_eligibility el ON el.reward_id = r.id
       WHERE r.beneficiary_user_id = $1
       ORDER BY r.created_at DESC
       LIMIT 100`,
      [userId]
    );

    const directReferrals = mp?.total_direct_referrals ?? treeRes.rows.filter((r) => r.level === 1).length;
    const totalNetworkMembers = mp?.total_downline_members ?? treeRes.rows.length;

    const approvedRewards = sumDecimals(
      rewardsRes.rows
        .filter((r) => r.status === "approved" || r.status === "credited")
        .map((r) => r.reward_amount)
    );
    const pendingRewards = sumDecimals(
      rewardsRes.rows.filter((r) => r.status === "pending").map((r) => r.reward_amount)
    );
    const unqualifiedRewards = sumDecimals(
      rewardsRes.rows.filter((r) => r.status === "unqualified").map((r) => r.reward_amount)
    );
    const reversedRewards = sumDecimals(
      rewardsRes.rows
        .filter((r) => r.status === "reversed" || r.status === "suspended" || r.status === "rejected")
        .map((r) => r.reward_amount)
    );

    const matchingLevelBreakdown = Array.isArray(mp?.level_breakdown) ? mp.level_breakdown : [];

    const levelSummary = Array.from({ length: 7 }, (_, i) => {
      const level = i + 1;
      const cfg = levelsRes.rows.find((l) => l.level === level);
      const membersAtLevel = treeRes.rows.filter((m) => m.level === level);
      const mb = matchingLevelBreakdown.find((b) => b.level === level);
      const levelRewards = sumDecimals(
        rewardsRes.rows
          .filter((rw) => rw.level === level && (rw.status === "credited" || rw.status === "approved"))
          .map((rw) => rw.reward_amount)
      );
      return {
        level,
        isActive: cfg?.is_active ?? false,
        proposedPercentage: cfg?.proposed_percentage ?? "0",
        approvedPercentage: cfg?.approved_percentage ?? "0",
        memberCount: membersAtLevel.length,
        verifiedMemberCount: membersAtLevel.filter((m) => m.kyc_verified).length,
        eligibleActivityCount: mb?.eligibleActivityCount ?? 0,
        matchingRequirement: mb?.matchingRequirement ?? 0,
        matchingStatus: mb?.status ?? "Not Qualified",
        approvedRewardsTotal: levelRewards.toFixed(2),
      };
    });

    return {
      referralCode: code,
      referralUrl: code ? `${env.NEXT_PUBLIC_APP_URL}/register?ref=${code}` : "",
      hasDepositedOrInvested,
      directReferrals,
      totalNetworkMembers,
      approvedRewardsTotal: approvedRewards.toFixed(2),
      pendingRewardsTotal: pendingRewards.toFixed(2),
      unqualifiedRewardsTotal: unqualifiedRewards.toFixed(2),
      reversedRewardsTotal: reversedRewards.toFixed(2),
      programActive: levelsRes.rows.some((l) => l.is_active),
      matching: {
        policyMode: mp?.policy_mode ?? rule.policyMode,
        directCountingMode: rule.directCountingMode,
        ratioDirectPerActivity: rule.ratioDirectPerActivity,
        enforceMatchingForPayout: rule.enforceMatchingForPayout,
        totalDirectReferrals: mp?.total_direct_referrals ?? directReferrals,
        eligibleDirectReferrals: mp?.eligible_direct_referral_count ?? 0,
        totalDownlineMembers: mp?.total_downline_members ?? totalNetworkMembers,
        eligibleDownlineActivity: mp?.eligible_downline_activity_count ?? 0,
        matchingRequirement: mp?.matching_requirement ?? 0,
        additionalReferralsRequired: mp?.additional_referrals_required ?? 0,
        matchingQualificationStatus: mp?.matching_qualification_status ?? "Not Qualified",
        approvedRewardsTotal: approvedRewards.toFixed(2),
        pendingRewardsTotal: pendingRewards.toFixed(2),
        unqualifiedRewardsTotal: unqualifiedRewards.toFixed(2),
        levelBreakdown: matchingLevelBreakdown,
        lastCalculatedAt: mp?.last_calculated_at ?? new Date().toISOString(),
      },
      levelSummary,
      // Anonymized direct referrals only (no name/email/phone PII)
      directReferralList: directRes.rows.map((row) => ({
        memberIdentifier: row.member_code ?? "R7-MEMBER",
        kycVerified: row.kyc_verified,
        joinedAt: row.joined_at,
        branchMembers: row.branch_members,
        branchActivityCount: row.branch_activity_count,
        countsAsAdditionalMatchingDirect:
          rule.directCountingMode === "all_eligible_directs" || row.branch_activity_count === 0,
      })),
      // Anonymized tree nodes only (no email/phone/name PII)
      treeNodes: treeRes.rows.map((row) => ({
        id: row.id,
        level: row.level,
        memberIdentifier: row.descendant_code ?? "R7-MEMBER",
        branchIdentifier: row.direct_branch_code ?? null,
        status: row.status,
        kycVerified: row.kyc_verified,
        joinedAt: row.joined_at,
      })),
      // Anonymized downline activity feed (no PII)
      downlineActivity: activityRes.rows.map((act) => ({
        id: act.id,
        level: act.level,
        memberIdentifier: act.member_code ?? "R7-MEMBER",
        activityReferenceId: act.activity_reference_id,
        activityType: act.activity_type,
        eligibleAmount: d(act.eligible_amount).toFixed(2),
        status: act.status,
        createdAt: act.created_at,
      })),
      rewardsHistory: rewardsRes.rows,
      qualificationHistory: qualHistoryRes.rows,
    };
  });
}
