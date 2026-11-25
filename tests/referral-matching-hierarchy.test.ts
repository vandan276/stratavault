import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closePool, withSystemContext, withUserContext } from "@/lib/db/pool";
import { loginUser, registerUser, verifyEmailToken } from "@/lib/auth/service";
import type { AuthenticatedSession } from "@/lib/auth/session";
import {
  adminAdjustUserWallet,
  getSystemLedgerAccountId,
  getUserLedgerAccountId,
  lockAndAdjustWallet,
  postLedgerTransaction,
  recordVerifiedFundingPoolInjection,
  runLedgerReconciliation,
} from "@/lib/ledger/engine";
import { generateBep20DepositSession } from "@/lib/bep20-gateway/sessions";
import { creditConfirmedBep20Session } from "@/lib/bep20-gateway/listener";
import { resetEnvCacheForTesting } from "@/lib/env";
import {
  accrueReferralRewardsForRevenueEvent,
  approveAndCreditReferralReward,
  configureReferralLevelGovernance,
  getUserReferralDashboard,
} from "@/lib/referrals/service";
import {
  distributeDepositReferralCommissions,
  hasUserDepositedOrInvested,
  recordEligibleReferralActivity,
  reverseOrInvalidateReferralActivity,
  updateMatchingRulePolicy,
} from "@/lib/referrals/matching";
import {
  changeUserSponsorAuthorized,
  exportAdminHierarchyReport,
  getAdminCommissionManagement,
  getAdminHierarchyAnalytics,
  getAdminHierarchyNodes,
  getAdminUserCompleteDownline,
  getAdminUserHierarchyDetail,
  getUserTeamDownline,
  getUserTeamHierarchy,
} from "@/lib/referrals/hierarchy";
import {
  assertHierarchyAccess,
  getReferralAdminCapabilities,
} from "@/lib/referrals/permissions";

function loadTestEnv() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith("#")) continue;
      const idx = t.indexOf("=");
      if (idx === -1) continue;
      const k = t.slice(0, idx).trim();
      const v = t.slice(idx + 1).trim();
      if (!(k in process.env)) process.env[k] = v;
    }
  }
}

async function seedUserDeposit(userId: string, amount = "100") {
  await withSystemContext(async (client) => {
    const treasuryAcc = await getSystemLedgerAccountId(client, "platform_treasury_bep20");
    const availAcc = await getUserLedgerAccountId(client, userId, "user_available");
    await lockAndAdjustWallet(client, userId, "USDT", { availableDelta: amount });
    await postLedgerTransaction(client, {
      referenceId: `TEST_SEED_DEP:${userId}:${crypto.randomUUID()}`,
      userId,
      transactionType: "deposit_credited",
      amount,
      description: "Test qualifying deposit",
      legs: [
        { accountId: treasuryAcc, entryType: "DEBIT", amount },
        { accountId: availAcc, userId, entryType: "CREDIT", amount },
      ],
    });
  });
}

async function createVerifiedUser(params: {
  fullName: string;
  referralCode?: string;
  country?: string;
}) {
  const res = await registerUser(
    {
      fullName: params.fullName,
      email: `r7-${crypto.randomUUID()}@example.com`,
      phoneNumber: "+12025550199",
      country: params.country ?? "US",
      password: "Royalty7Password123!",
      confirmPassword: "Royalty7Password123!",
      referralCode: params.referralCode ?? "",
    },
    {
      ipAddress: "127.0.0.1",
      userAgent: "vitest",
      allowRootRegistration: !params.referralCode,
    }
  );
  await verifyEmailToken(res.devVerificationToken!);
  return res;
}

function makeMockSession(role: AuthenticatedSession["primaryRole"], userId: string): AuthenticatedSession {
  return {
    sessionId: "sess-test",
    userId,
    email: `${role}@royalty7.local`,
    fullName: role,
    status: "active",
    emailVerified: true,
    mfaEnabled: false,
    mfaVerified: false,
    kycStatus: "verified",
    countryCode: "US",
    jurisdictionStatus: "allowed",
    roles: [role],
    permissions: role === "user" ? [] : ["referrals.read"],
    primaryRole: role,
  };
}

beforeAll(async () => {
  loadTestEnv();
  // Ensure clean default matching rule & fund referral reward pool
  await withSystemContext(async (client) => {
    const anyUser = await client.query<{ id: string }>(`SELECT id FROM public.users LIMIT 1`);
    const adminId = anyUser.rows[0]?.id;
    if (adminId) {
      await recordVerifiedFundingPoolInjection(client, {
        referenceId: `TEST_REF_POOL:${crypto.randomUUID()}`,
        poolCategory: "platform_referral_funding_pool",
        amount: "5000",
        fundingSourceReference: "AUDITED-REVENUE-POOL-TEST",
        adminUserId: adminId,
      });
    }
  });
});

afterAll(async () => {
  // Restore default policy and inactive level governance after tests
  await withSystemContext(async (client) => {
    await client.query(
      `UPDATE public.referral_matching_rules
       SET policy_mode = 'cumulative',
           direct_counting_mode = 'exclude_source_branches',
           ratio_direct_per_activity = 1.0000,
           require_active_direct = TRUE,
           require_kyc_direct = FALSE,
           require_email_verified_direct = FALSE,
           enforce_matching_for_payout = TRUE
       WHERE is_active = TRUE`
    );
    await client.query(
      `UPDATE public.referral_levels
       SET is_active = FALSE, approved_percentage = 0, legal_approved = FALSE,
           legal_approval_ref = NULL, funding_source_verified = FALSE`
    );
  });
  await closePool();
});

describe("Royalty 7 — Referral Matching System & Complete Hierarchy Management (12 Scenarios)", () => {
  it("Scenarios 1–5, 8, 12: Direct referral -> downline eligible activity -> matching requirement updates -> additional direct qualifies -> duplicate reward prevented -> reversed/ineligible activity excluded", async () => {
    const admin = await createVerifiedUser({ fullName: "Governance Super Admin" });

    // Activate Level 1 (5%) & Level 2 (3%) with legal & funding attestation
    await configureReferralLevelGovernance({
      level: 1,
      approvedPercentage: "5.00",
      isActive: true,
      legalApprovalRef: "R7-LEGAL-L1",
      fundingSourceDescription: "Audited Platform Fee Revenue",
      adminUserId: admin.userId,
    });
    await configureReferralLevelGovernance({
      level: 2,
      approvedPercentage: "3.00",
      isActive: true,
      legalApprovalRef: "R7-LEGAL-L2",
      fundingSourceDescription: "Audited Platform Fee Revenue",
      adminUserId: admin.userId,
    });

    // Scenario 1: User A directly refers User B (User A has deposited so A is eligible to earn commissions)
    const userA = await createVerifiedUser({ fullName: "Sponsor Alpha" });
    await seedUserDeposit(userA.userId, "100");
    const userB = await createVerifiedUser({
      fullName: "Direct Beta",
      referralCode: userA.referralCode,
    });

    const dash1 = await getUserReferralDashboard(userA.userId);
    expect(dash1.matching.totalDirectReferrals).toBe(1);
    expect(dash1.matching.eligibleDownlineActivity).toBe(0);
    expect(dash1.matching.matchingRequirement).toBe(0);

    // Scenario 2 & 3: Referred user B generates 1 eligible revenue activity -> A's matching requirement updates to 1
    const actRef1 = `REV_ACT_1:${crypto.randomUUID()}`;
    const act1 = await recordEligibleReferralActivity({
      sourceUserId: userB.userId,
      activityReferenceId: actRef1,
      activityType: "approved_platform_fee_share",
      eligibleRevenueAmount: "200",
      fundingSourceReference: "AUDITED-REVENUE-POOL-TEST",
      adminUserId: admin.userId,
    });
    expect(act1.accruedCount).toBe(1);
    expect(act1.idempotentHit).toBe(false);

    const dash2 = await getUserReferralDashboard(userA.userId);
    expect(dash2.matching.eligibleDownlineActivity).toBe(1);
    expect(dash2.matching.matchingRequirement).toBe(1);
    // B is the origin branch of activity, so A needs 1 additional direct referral!
    expect(dash2.matching.eligibleDirectReferrals).toBe(0);
    expect(dash2.matching.additionalReferralsRequired).toBe(1);
    expect(dash2.matching.matchingQualificationStatus).toBe("Not Qualified");
    expect(dash2.unqualifiedRewardsTotal).toBe("10.00");

    // Must NOT allow paying out an unqualified reward!
    await expect(
      approveAndCreditReferralReward({
        rewardId: act1.rewardIds[0]!,
        adminUserId: admin.userId,
        decision: "approve_and_credit",
      })
    ).rejects.toThrow(/Matching qualification status/i);

    // Scenario 8: Duplicate reward processing with same activityReferenceId is prevented!
    const dupAct = await accrueReferralRewardsForRevenueEvent({
      sourceUserId: userB.userId,
      activityReferenceId: actRef1,
      activityType: "approved_platform_fee_share",
      eligibleRevenueAmount: "200",
      fundingSourceReference: "AUDITED-REVENUE-POOL-TEST",
      adminUserId: admin.userId,
    });
    expect(dupAct.idempotentHit).toBe(true);
    expect(dupAct.accruedCount).toBe(0);

    // Scenario 4 & 5: Sponsor A adds an additional direct referral (User C) -> recalculated to Qualified!
    await createVerifiedUser({
      fullName: "Additional Direct Gamma",
      referralCode: userA.referralCode,
    });

    const dash3 = await getUserReferralDashboard(userA.userId);
    expect(dash3.matching.totalDirectReferrals).toBe(2);
    expect(dash3.matching.eligibleDirectReferrals).toBe(1);
    expect(dash3.matching.matchingRequirement).toBe(1);
    expect(dash3.matching.additionalReferralsRequired).toBe(0);
    expect(dash3.matching.matchingQualificationStatus).toBe("Qualified");
    // Reward promoted from unqualified -> pending (NOT auto-paid!)
    expect(dash3.pendingRewardsTotal).toBe("10.00");
    expect(dash3.approvedRewardsTotal).toBe("0.00");
    expect(dash3.qualificationHistory.length).toBeGreaterThanOrEqual(2);

    // Now authorized admin approves & credits the qualified reward
    const credited = await approveAndCreditReferralReward({
      rewardId: act1.rewardIds[0]!,
      adminUserId: admin.userId,
      decision: "approve_and_credit",
    });
    expect(credited.status).toBe("credited");

    // Scenario 12: Ineligible activity does NOT count toward qualification; reversed activity removes requirement & reverses reward
    const ineligRef = `INELIG_ACT:${crypto.randomUUID()}`;
    const inelig = await recordEligibleReferralActivity({
      sourceUserId: userB.userId,
      activityReferenceId: ineligRef,
      activityType: "approved_platform_fee_share",
      eligibleRevenueAmount: "500",
      fundingSourceReference: "AUDITED-REVENUE-POOL-TEST",
      status: "ineligible",
      adminUserId: admin.userId,
    });
    expect(inelig.accruedCount).toBe(0);

    const dashAfterInelig = await getUserReferralDashboard(userA.userId);
    // Still 1 eligible activity (ineligible was ignored)
    expect(dashAfterInelig.matching.eligibleDownlineActivity).toBe(1);

    // Now reverse act1 -> eligible downline activity drops to 0 and credited reward is reversed!
    const revRes = await reverseOrInvalidateReferralActivity({
      activityId: act1.activityId,
      targetStatus: "reversed",
      adminUserId: admin.userId,
      reason: "Chargeback / revenue reversal",
    });
    expect(revRes.status).toBe("reversed");

    const dashAfterRev = await getUserReferralDashboard(userA.userId);
    expect(dashAfterRev.matching.eligibleDownlineActivity).toBe(0);
    expect(dashAfterRev.matching.matchingRequirement).toBe(0);
    expect(dashAfterRev.approvedRewardsTotal).toBe("0.00");
    expect(dashAfterRev.reversedRewardsTotal).toBe("10.00");
  });

  it("Scenarios 6 & 7: Multiple branches, 8+ hierarchy levels, cumulative vs per-level explicit policy, and cycle/self-referral prevention", async () => {
    const admin = await createVerifiedUser({ fullName: "Multi-Level Admin" });

    // Activate Levels 1..7 with proposed rates 5, 3, 2, 1, 1, 0.5, 0.5
    const rates = ["5.00", "3.00", "2.00", "1.00", "1.00", "0.50", "0.50"];
    for (let lvl = 1; lvl <= 7; lvl++) {
      await configureReferralLevelGovernance({
        level: lvl,
        approvedPercentage: rates[lvl - 1]!,
        isActive: true,
        legalApprovalRef: `R7-LEGAL-L${lvl}`,
        fundingSourceDescription: "Audited Platform Fee Revenue",
        adminUserId: admin.userId,
      });
    }

    // Build an 8-level chain: Root -> G1 -> G2 -> G3 -> G4 -> G5 -> G6 -> G7 -> G8 (deeper than 7!)
    const chain: Array<{ userId: string; referralCode: string }> = [];
    for (let i = 0; i <= 8; i++) {
      const u = await createVerifiedUser({
        fullName: `Chain Gen ${i}`,
        referralCode: i === 0 ? "" : chain[i - 1]!.referralCode,
      });
      if (i <= 6) {
        await seedUserDeposit(u.userId, "50");
      }
      chain.push(u);
    }
    const root = chain[0]!;
    const gen1 = chain[1]!;
    const gen7 = chain[7]!;
    const gen8 = chain[8]!;

    // Add Branch 2 & Branch 3 under Root (Scenario 6: multiple branches!)
    const branch2 = await createVerifiedUser({
      fullName: "Branch Two Direct",
      referralCode: root.referralCode,
    });
    const branch2Child = await createVerifiedUser({
      fullName: "Branch Two Child",
      referralCode: branch2.referralCode,
    });
    const extraDirect1 = await createVerifiedUser({
      fullName: "Extra Direct One",
      referralCode: root.referralCode,
    });
    const extraDirect2 = await createVerifiedUser({
      fullName: "Extra Direct Two",
      referralCode: root.referralCode,
    });

    // Verify self-referral and circular sponsor change are blocked!
    await expect(
      changeUserSponsorAuthorized({
        targetUserId: root.userId,
        newSponsorUserId: root.userId,
        reason: "Invalid self referral attempt",
        adminUserId: admin.userId,
      })
    ).rejects.toThrow(/Self-referral/i);

    await expect(
      changeUserSponsorAuthorized({
        targetUserId: root.userId,
        newSponsorUserId: gen8.userId,
        reason: "Invalid cycle attempt",
        adminUserId: admin.userId,
      })
    ).rejects.toThrow(/Circular referral/i);

    // Record eligible activity at Gen 7 (reaches Root at L7, Gen1 at L6, ..., Gen6 at L1 -> 7 rewards!)
    const actG7 = await recordEligibleReferralActivity({
      sourceUserId: gen7.userId,
      activityReferenceId: `MULTI_LVL_G7:${crypto.randomUUID()}`,
      activityType: "approved_revenue_distribution_share",
      eligibleRevenueAmount: "1000",
      fundingSourceReference: "AUDITED-REVENUE-POOL-TEST",
      adminUserId: admin.userId,
    });
    expect(actG7.accruedCount).toBe(7);

    // Record eligible activity on Branch 2 child (L2 for Root) and Branch 2 itself (L1 for Root)
    await recordEligibleReferralActivity({
      sourceUserId: branch2Child.userId,
      activityReferenceId: `BRANCH2_CHILD:${crypto.randomUUID()}`,
      activityType: "approved_platform_fee_share",
      eligibleRevenueAmount: "100",
      fundingSourceReference: "AUDITED-REVENUE-POOL-TEST",
      adminUserId: admin.userId,
    });
    await recordEligibleReferralActivity({
      sourceUserId: branch2.userId,
      activityReferenceId: `BRANCH2_DIRECT:${crypto.randomUUID()}`,
      activityType: "approved_platform_fee_share",
      eligibleRevenueAmount: "100",
      fundingSourceReference: "AUDITED-REVENUE-POOL-TEST",
      adminUserId: admin.userId,
    });

    // Cumulative check for Root: 3 activities across 2 active branches (gen1, branch2)
    // Extra non-source directs: extraDirect1, extraDirect2 = 2 -> Progress 2 / 3 = Partially Qualified!
    const rootDashCum = await getUserReferralDashboard(root.userId);
    expect(rootDashCum.matching.policyMode).toBe("cumulative");
    expect(rootDashCum.matching.eligibleDownlineActivity).toBe(3);
    expect(rootDashCum.matching.matchingRequirement).toBe(3);
    expect(rootDashCum.matching.eligibleDirectReferrals).toBe(2);
    expect(rootDashCum.matching.additionalReferralsRequired).toBe(1);
    expect(rootDashCum.matching.matchingQualificationStatus).toBe("Partially Qualified");
    // Verify deeper generation (Gen 8) is tracked in totalDownlineMembers (8 chain + 4 others = 12)
    expect(rootDashCum.matching.totalDownlineMembers).toBe(12);

    // Switch explicit policy to 'per_level' -> L1 has 1 act (req 1), L2 has 1 act (req 1), L7 has 1 act (req 1)
    // With 2 non-source directs, EVERY individual level (L1, L2, L7) is independently Qualified!
    await updateMatchingRulePolicy({
      policyMode: "per_level",
      directCountingMode: "exclude_source_branches",
      ratioDirectPerActivity: "1.0000",
      requireActiveDirect: true,
      requireKycDirect: false,
      requireEmailVerifiedDirect: false,
      enforceMatchingForPayout: true,
      adminUserId: admin.userId,
    });

    const rootDashPerLevel = await getUserReferralDashboard(root.userId);
    expect(rootDashPerLevel.matching.policyMode).toBe("per_level");
    expect(rootDashPerLevel.matching.matchingQualificationStatus).toBe("Qualified");
    expect(extraDirect1.userId).toBeTruthy();
    expect(extraDirect2.userId).toBeTruthy();
    expect(gen1.userId).toBeTruthy();

    // Restore cumulative mode
    await updateMatchingRulePolicy({
      policyMode: "cumulative",
      directCountingMode: "exclude_source_branches",
      ratioDirectPerActivity: "1.0000",
      requireActiveDirect: true,
      requireKycDirect: false,
      requireEmailVerifiedDirect: false,
      enforceMatchingForPayout: true,
      adminUserId: admin.userId,
    });
  });

  it("Scenarios 9, 10, 11: Super Admin complete hierarchy inspection, RBAC & RLS isolation, and CSV/Excel export accuracy", async () => {
    const admin = await createVerifiedUser({ fullName: "Super Admin Inspector", country: "GB" });
    const rootU = await createVerifiedUser({ fullName: "Export Root Alpha", country: "CA" });
    const childU = await createVerifiedUser({
      fullName: "Export Child Beta",
      referralCode: rootU.referralCode,
      country: "DE",
    });
    const grandChildU = await createVerifiedUser({
      fullName: "Export Grandchild Gamma",
      referralCode: childU.referralCode,
      country: "SG",
    });
    const unrelatedUser = await createVerifiedUser({ fullName: "Unrelated Private User", country: "AU" });

    // Scenario 9: Super Admin inspects complete hierarchy (search + ancestor path + lazy children + detail + complete downline + analytics)
    const searchRes = await getAdminHierarchyNodes(
      { search: grandChildU.email },
      { userId: admin.userId, role: "super_admin", ipAddress: "127.0.0.1" }
    );
    expect(searchRes.nodes.length).toBe(1);
    expect(searchRes.nodes[0]!.userId).toBe(grandChildU.userId);
    expect(searchRes.nodes[0]!.ancestorPath?.map((a) => a.userId)).toEqual([
      rootU.userId,
      childU.userId,
    ]);

    // Lazy children expansion for rootU
    const childrenRes = await getAdminHierarchyNodes(
      { parentUserId: rootU.userId },
      { userId: admin.userId, role: "super_admin", ipAddress: "127.0.0.1" }
    );
    expect(childrenRes.nodes.map((n) => n.userId)).toContain(childU.userId);

    // Individual User Hierarchy Details + VIEW COMPLETE DOWNLINE
    const superCaps = getReferralAdminCapabilities(makeMockSession("super_admin", admin.userId));
    const detail = await getAdminUserHierarchyDetail({
      targetUserId: rootU.userId,
      capabilities: superCaps,
      actor: { userId: admin.userId, role: "super_admin", ipAddress: "127.0.0.1" },
    });
    expect(detail.profile.userId).toBe(rootU.userId);
    expect(detail.matchingProgress.totalDownlineMembers).toBe(2);
    expect(detail.directReferrals.length).toBe(1);

    const completeDownline = await getAdminUserCompleteDownline({
      targetUserId: rootU.userId,
      actor: { userId: admin.userId, role: "super_admin", ipAddress: "127.0.0.1" },
    });
    expect(completeDownline.members.map((m) => m.userId)).toEqual([
      childU.userId,
      grandChildU.userId,
    ]);
    expect(completeDownline.members[0]!.relativeDepth).toBe(1);
    expect(completeDownline.members[1]!.relativeDepth).toBe(2);

    // Analytics & Commission Management return dynamic DB data
    const analytics = await getAdminHierarchyAnalytics();
    expect(analytics.totalRootUsers).toBeGreaterThan(0);
    expect(analytics.totalNetworkMembers).toBeGreaterThanOrEqual(analytics.totalRootUsers);

    const comm = await getAdminCommissionManagement(
      { page: 1, limit: 10 },
      { userId: admin.userId, role: "super_admin", ipAddress: "127.0.0.1" }
    );
    expect(comm.matchingRule.policyMode).toBe("cumulative");

    // Verify administrative hierarchy access was recorded in immutable referral_hierarchy_audit
    const auditCount = await withSystemContext(async (client) => {
      const r = await client.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM public.referral_hierarchy_audit WHERE actor_user_id = $1`,
        [admin.userId]
      );
      return r.rows[0]!.cnt;
    });
    expect(auditCount).toBeGreaterThanOrEqual(4);

    // Scenario 10: Ordinary users CANNOT access other users' private hierarchy or admin endpoints
    const userSession = makeMockSession("user", unrelatedUser.userId);
    expect(() => assertHierarchyAccess(userSession, "complete")).toThrow(/Access denied/i);
    expect(() => assertHierarchyAccess(userSession, "export")).toThrow(/Access denied/i);
    expect(() => assertHierarchyAccess(userSession, "commissions_read")).toThrow(/Access denied/i);

    // Support admin cannot view complete hierarchy or export; Auditor is read-only
    const supportSession = makeMockSession("support_admin", admin.userId);
    expect(() => assertHierarchyAccess(supportSession, "complete")).toThrow(/Access denied/i);
    expect(() => assertHierarchyAccess(supportSession, "export")).toThrow(/Access denied/i);
    expect(() => assertHierarchyAccess(supportSession, "restricted_user")).not.toThrow();

    const auditorSession = makeMockSession("auditor", admin.userId);
    expect(() => assertHierarchyAccess(auditorSession, "complete")).not.toThrow();
    expect(() => assertHierarchyAccess(auditorSession, "commissions_manage")).toThrow(/Access denied/i);
    expect(() => assertHierarchyAccess(auditorSession, "matching_rules")).toThrow(/Access denied/i);

    // PostgreSQL RLS prevents ordinary user from reading another user's closure, matching progress, or hierarchy audit
    await withUserContext(unrelatedUser.userId, "user", async (client) => {
      const leakedClosure = await client.query(
        `SELECT ancestor_user_id FROM public.referral_closure WHERE ancestor_user_id = $1`,
        [rootU.userId]
      );
      expect(leakedClosure.rows.length).toBe(0);

      const leakedProgress = await client.query(
        `SELECT user_id FROM public.referral_matching_progress WHERE user_id = $1`,
        [rootU.userId]
      );
      expect(leakedProgress.rows.length).toBe(0);

      const leakedAudit = await client.query(`SELECT id FROM public.referral_hierarchy_audit`);
      expect(leakedAudit.rows.length).toBe(0);
    });

    // Own user dashboard leaks ZERO PII of downline
    const rootDash = await getUserReferralDashboard(rootU.userId);
    const jsonStr = JSON.stringify(rootDash);
    expect(jsonStr).not.toContain("Export Child Beta");
    expect(jsonStr).not.toContain(childU.email);
    expect(jsonStr).not.toContain("Export Grandchild Gamma");
    expect(jsonStr).not.toContain(grandChildU.email);

    // Scenario 11: Exported CSV & Excel reports match exact database records
    const csvExport = await exportAdminHierarchyReport(
      { search: "Export " },
      "csv",
      { userId: admin.userId, role: "super_admin", ipAddress: "127.0.0.1" }
    );
    const exportedUserIds = csvExport.rows.map((r) => r.user_id);
    expect(exportedUserIds).toContain(rootU.userId);
    expect(exportedUserIds).toContain(childU.userId);
    expect(exportedUserIds).toContain(grandChildU.userId);

    const csvText = csvExport.buffer.toString("utf8");
    const csvLines = csvText.trim().split("\n");
    expect(csvLines.length).toBe(csvExport.rows.length + 1); // header + rows
    expect(csvText).toContain(rootU.email);
    expect(csvText).toContain(childU.email);
    expect(csvText).toContain(grandChildU.email);

    const xlsxExport = await exportAdminHierarchyReport(
      { search: "Export " },
      "xlsx",
      { userId: admin.userId, role: "super_admin", ipAddress: "127.0.0.1" }
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxExport.buffer as unknown as ArrayBuffer);
    const sheet = wb.getWorksheet("REFERRAL_HIERARCHY");
    expect(sheet).toBeDefined();
    expect(sheet!.rowCount).toBe(xlsxExport.rows.length + 1);
    const excelEmails: string[] = [];
    sheet!.eachRow((row, rowIdx) => {
      if (rowIdx > 1) excelEmails.push(String(row.getCell(4).value));
    });
    expect(excelEmails).toContain(rootU.email);
    expect(excelEmails).toContain(childU.email);
    expect(excelEmails).toContain(grandChildU.email);
  });

  it("Scenario 13: enforces mandatory valid referral code on public signup and auto-activates accounts without email verification", async () => {
    const sponsor = await createVerifiedUser({ fullName: "Invite Sponsor" });

    // 1. Missing referral code must be rejected on public signup
    await expect(
      registerUser(
        {
          fullName: "No Ref User",
          email: `noref-${crypto.randomUUID()}@example.com`,
          phoneNumber: "+12025550171",
          country: "US",
          password: "Royalty7Password123!",
          confirmPassword: "Royalty7Password123!",
          referralCode: "",
        },
        { ipAddress: "127.0.0.1", userAgent: "vitest" }
      )
    ).rejects.toThrow(/referral code is required/i);

    // 2. Unknown / invalid referral code must be rejected
    await expect(
      registerUser(
        {
          fullName: "Bad Ref User",
          email: `badref-${crypto.randomUUID()}@example.com`,
          phoneNumber: "+12025550172",
          country: "US",
          password: "Royalty7Password123!",
          confirmPassword: "Royalty7Password123!",
          referralCode: "INVALID999",
        },
        { ipAddress: "127.0.0.1", userAgent: "vitest" }
      )
    ).rejects.toThrow(/invalid or inactive/i);

    // 3. Valid referral code immediately creates an active, verified account without calling verifyEmailToken
    const invitedEmail = `invited-${crypto.randomUUID()}@example.com`;
    const invited = await registerUser(
      {
        fullName: "Invited Instant Active",
        email: invitedEmail,
        phoneNumber: "+12025550173",
        country: "US",
        password: "Royalty7Password123!",
        confirmPassword: "Royalty7Password123!",
        referralCode: sponsor.referralCode,
      },
      { ipAddress: "127.0.0.1", userAgent: "vitest" }
    );

    const dbUser = await withSystemContext(async (client) => {
      const r = await client.query<{
        status: string;
        email_verified: boolean;
        email_verified_at: Date | null;
      }>(
        `SELECT status, email_verified, email_verified_at FROM public.users WHERE id = $1`,
        [invited.userId]
      );
      return r.rows[0]!;
    });
    expect(dbUser.status).toBe("active");
    expect(dbUser.email_verified).toBe(true);
    expect(dbUser.email_verified_at).not.toBeNull();

    // User can sign in immediately without any email verification step
    const loginRes = await loginUser(
      { email: invitedEmail, password: "Royalty7Password123!" },
      { ipAddress: "127.0.0.1", userAgent: "vitest" }
    );
    expect(loginRes.requiresMfa).toBe(false);
    expect("session" in loginRes && Boolean(loginRes.session?.sessionId)).toBe(true);
  });

  it("Scenario 14: serves user-scoped team hierarchy tree with lazy expansion, level analytics, zero contact PII, and strict subtree isolation", async () => {
    const outsider = await createVerifiedUser({ fullName: "Outsider Root" });
    const leader = await createVerifiedUser({ fullName: "Team Leader" });
    const l1 = await createVerifiedUser({
      fullName: "Direct Member L1",
      referralCode: leader.referralCode,
    });
    const l2 = await createVerifiedUser({
      fullName: "Second Gen Member L2",
      referralCode: l1.referralCode,
    });

    // 1. Root tree returns L1 directs + accurate analytics
    const rootTree = await getUserTeamHierarchy({
      viewerUserId: leader.userId,
      includeAnalytics: true,
    });
    expect(rootTree.rootNode?.userId).toBe(leader.userId);
    expect(rootTree.nodes.map((n) => n.userId)).toEqual([l1.userId]);
    expect(rootTree.nodes[0]?.hasChildren).toBe(true);
    expect(rootTree.analytics?.totalTeamMembers).toBe(2);
    expect(rootTree.analytics?.directReferrals).toBe(1);
    expect(rootTree.analytics?.deepestLevel).toBe(2);

    // 2. Lazy expansion of L1 returns L2 without leaking downline email
    const childrenRes = await getUserTeamHierarchy({
      viewerUserId: leader.userId,
      parentUserId: l1.userId,
    });
    expect(childrenRes.nodes.map((n) => n.userId)).toEqual([l2.userId]);
    expect(childrenRes.nodes[0]?.relativeLevel).toBe(2);
    const serialized = JSON.stringify({ rootTree, childrenRes });
    expect(serialized).not.toContain(l1.email);
    expect(serialized).not.toContain(l2.email);

    // 3. Flat downline returns all 2 descendants with generation filter support
    const flatAll = await getUserTeamDownline({ viewerUserId: leader.userId });
    expect(flatAll.members.length).toBe(2);
    const flatL2 = await getUserTeamDownline({ viewerUserId: leader.userId, depth: 2 });
    expect(flatL2.members.map((m) => m.userId)).toEqual([l2.userId]);

    // 4. Strict subtree isolation: user cannot inspect outsider OR their own upline
    await expect(
      getUserTeamHierarchy({ viewerUserId: leader.userId, parentUserId: outsider.userId })
    ).rejects.toThrow(/own downline/i);
    await expect(
      getUserTeamHierarchy({ viewerUserId: l1.userId, parentUserId: leader.userId })
    ).rejects.toThrow(/own downline/i);
    await expect(
      getUserTeamDownline({ viewerUserId: l1.userId, targetUserId: outsider.userId })
    ).rejects.toThrow(/own downline/i);
  });

  it("Scenario 15: automatically credits L1–L7 referral commissions on confirmed deposits ONLY to uplines who have deposited/invested and permanently forfeits for unfunded uplines", async () => {
    const prevMnemonic = process.env.HD_WALLET_MNEMONIC;
    const prevMaster = process.env.MASTER_SWEEP_WALLET_ADDRESS;
    process.env.HD_WALLET_MNEMONIC =
      "test test test test test test test test test test test junk";
    process.env.MASTER_SWEEP_WALLET_ADDRESS = "0x4eE1c189bA2BAb1E61fC7274Eec00aE5231B66eB";
    resetEnvCacheForTesting();

    try {
      const admin = await createVerifiedUser({ fullName: "Deposit Comm Admin" });
      await configureReferralLevelGovernance({
        level: 1,
        approvedPercentage: "5.00",
        isActive: true,
        legalApprovalRef: "R7-DEP-L1",
        fundingSourceDescription: "Authorized Platform Revenue Pool",
        adminUserId: admin.userId,
      });
      await configureReferralLevelGovernance({
        level: 2,
        approvedPercentage: "3.00",
        isActive: true,
        legalApprovalRef: "R7-DEP-L2",
        fundingSourceDescription: "Authorized Platform Revenue Pool",
        adminUserId: admin.userId,
      });

      // Chain: GrandSponsor (DEPOSITED) -> UnfundedSponsor (NO DEPOSIT) -> DepositorB
      const grandSponsor = await createVerifiedUser({ fullName: "Grand Sponsor Funded" });
      await seedUserDeposit(grandSponsor.userId, "100");

      const unfundedSponsor = await createVerifiedUser({
        fullName: "Unfunded Direct Sponsor",
        referralCode: grandSponsor.referralCode,
      });
      const depositorB = await createVerifiedUser({
        fullName: "Referred Depositor B",
        referralCode: unfundedSponsor.referralCode,
      });

      // Verify dashboard flags before deposit
      const unfDashBefore = await getUserReferralDashboard(unfundedSponsor.userId);
      expect(unfDashBefore.hasDepositedOrInvested).toBe(false);
      const grandDashBefore = await getUserReferralDashboard(grandSponsor.userId);
      expect(grandDashBefore.hasDepositedOrInvested).toBe(true);

      // 1. Depositor B makes a confirmed BEP-20 deposit of 200 USDT
      const sessB = await generateBep20DepositSession(depositorB.userId, "200.00");
      await creditConfirmedBep20Session({
        sessionId: sessB.id,
        txHash: `0x${crypto.randomBytes(32).toString("hex")}`,
        fromAddress: "0x2222222222222222222222222222222222222222",
        amountUsdt: "200.00",
        blockNumber: 46_000_001,
        confirmations: 16,
      });

      // UnfundedSponsor (L1) MUST get 0.00 USDT and 0 reward rows (permanently forfeited!)
      // GrandSponsor (L2, funded) MUST immediately receive 3% of 200 = 6.00 USDT!
      const afterB = await withSystemContext(async (client) => {
        const unfW = await client.query<{ referral_balance: string }>(
          `SELECT referral_balance::text FROM public.wallets WHERE user_id = $1 AND currency = 'USDT'`,
          [unfundedSponsor.userId]
        );
        const unfRw = await client.query<{ cnt: number }>(
          `SELECT COUNT(*)::int AS cnt FROM public.referral_rewards WHERE beneficiary_user_id = $1`,
          [unfundedSponsor.userId]
        );
        const unfAudit = await client.query<{ cnt: number }>(
          `SELECT COUNT(*)::int AS cnt FROM public.referral_hierarchy_audit
           WHERE target_user_id = $1 AND action_type = 'referral_commission_forfeited_no_deposit'`,
          [unfundedSponsor.userId]
        );
        const grandW = await client.query<{ referral_balance: string }>(
          `SELECT referral_balance::text FROM public.wallets WHERE user_id = $1 AND currency = 'USDT'`,
          [grandSponsor.userId]
        );
        return {
          unfRefBal: Number(unfW.rows[0]?.referral_balance ?? "0"),
          unfRewardCount: unfRw.rows[0]?.cnt ?? 0,
          unfForfeitAudits: unfAudit.rows[0]?.cnt ?? 0,
          grandRefBal: Number(grandW.rows[0]?.referral_balance ?? "0"),
        };
      });

      expect(afterB.unfRefBal).toBe(0);
      expect(afterB.unfRewardCount).toBe(0);
      expect(afterB.unfForfeitAudits).toBeGreaterThanOrEqual(1);
      expect(afterB.grandRefBal).toBeCloseTo(6, 6);

      // 2. UnfundedSponsor deposits 50 USDT LATER -> MUST STILL NEVER receive the forfeited 10 USDT from Depositor B!
      const sessUnf = await generateBep20DepositSession(unfundedSponsor.userId, "50.00");
      await creditConfirmedBep20Session({
        sessionId: sessUnf.id,
        txHash: `0x${crypto.randomBytes(32).toString("hex")}`,
        fromAddress: "0x3333333333333333333333333333333333333333",
        amountUsdt: "50.00",
        blockNumber: 46_000_020,
        confirmations: 16,
      });

      const unfDashAfterOwnDep = await getUserReferralDashboard(unfundedSponsor.userId);
      expect(unfDashAfterOwnDep.hasDepositedOrInvested).toBe(true);

      const checkNoRetro = await withSystemContext(async (client) => {
        const unfW = await client.query<{ referral_balance: string }>(
          `SELECT referral_balance::text FROM public.wallets WHERE user_id = $1 AND currency = 'USDT'`,
          [unfundedSponsor.userId]
        );
        // GrandSponsor (L1 of UnfundedSponsor) DOES get 5% of 50 = 2.50 USDT -> total 8.50 USDT!
        const grandW = await client.query<{ referral_balance: string }>(
          `SELECT referral_balance::text FROM public.wallets WHERE user_id = $1 AND currency = 'USDT'`,
          [grandSponsor.userId]
        );
        return {
          unfRefBal: Number(unfW.rows[0]?.referral_balance ?? "0"),
          grandRefBal: Number(grandW.rows[0]?.referral_balance ?? "0"),
        };
      });
      expect(checkNoRetro.unfRefBal).toBe(0);
      expect(checkNoRetro.grandRefBal).toBeCloseTo(8.5, 6);

      // 3. NOW a new referred user C (under UnfundedSponsor, who is now funded!) deposits 100 USDT
      //    -> UnfundedSponsor earns L1 5% = 5.00 USDT, GrandSponsor earns L2 3% = 3.00 USDT!
      const depositorC = await createVerifiedUser({
        fullName: "Referred Depositor C",
        referralCode: unfundedSponsor.referralCode,
      });
      const sessC = await generateBep20DepositSession(depositorC.userId, "100.00");
      await creditConfirmedBep20Session({
        sessionId: sessC.id,
        txHash: `0x${crypto.randomBytes(32).toString("hex")}`,
        fromAddress: "0x4444444444444444444444444444444444444444",
        amountUsdt: "100.00",
        blockNumber: 46_000_040,
        confirmations: 16,
      });

      const finalCheck = await withSystemContext(async (client) => {
        const unfW = await client.query<{ referral_balance: string }>(
          `SELECT referral_balance::text FROM public.wallets WHERE user_id = $1 AND currency = 'USDT'`,
          [unfundedSponsor.userId]
        );
        const grandW = await client.query<{ referral_balance: string }>(
          `SELECT referral_balance::text FROM public.wallets WHERE user_id = $1 AND currency = 'USDT'`,
          [grandSponsor.userId]
        );
        const recon = await runLedgerReconciliation(client);
        return {
          unfRefBal: Number(unfW.rows[0]?.referral_balance ?? "0"),
          grandRefBal: Number(grandW.rows[0]?.referral_balance ?? "0"),
          ledgerInvariantMatched: recon.ledgerInvariantMatched,
          walletParityMatched: recon.walletParityMatched,
        };
      });

      expect(finalCheck.unfRefBal).toBeCloseTo(5, 6);
      expect(finalCheck.grandRefBal).toBeCloseTo(11.5, 6);
      expect(finalCheck.ledgerInvariantMatched).toBe(true);
      expect(finalCheck.walletParityMatched).toBe(true);
    } finally {
      if (prevMnemonic === undefined) delete process.env.HD_WALLET_MNEMONIC;
      else process.env.HD_WALLET_MNEMONIC = prevMnemonic;
      if (prevMaster === undefined) delete process.env.MASTER_SWEEP_WALLET_ADDRESS;
      else process.env.MASTER_SWEEP_WALLET_ADDRESS = prevMaster;
      resetEnvCacheForTesting();
    }
  });

  it("Scenario 16: Admin manual Main Available Wallet credit counts as funded for referrers and triggers L1–L7 referral commissions with unfunded forfeiture", async () => {
    const admin = await createVerifiedUser({ fullName: "Manual Adj Comm Admin" });
    await configureReferralLevelGovernance({
      level: 1,
      approvedPercentage: "5.00",
      isActive: true,
      legalApprovalRef: "R7-ADJ-L1",
      fundingSourceDescription: "Authorized Platform Revenue Pool",
      adminUserId: admin.userId,
    });
    await configureReferralLevelGovernance({
      level: 2,
      approvedPercentage: "3.00",
      isActive: true,
      legalApprovalRef: "R7-ADJ-L2",
      fundingSourceDescription: "Authorized Platform Revenue Pool",
      adminUserId: admin.userId,
    });

    // Chain: GrandManualFunded (funded ONLY via Admin Main Wallet Add) -> UnfundedL1 -> Downline1
    const grandManual = await createVerifiedUser({ fullName: "Grand Sponsor Manual Funded" });
    const l1Sponsor = await createVerifiedUser({
      fullName: "L1 Sponsor Initially Unfunded",
      referralCode: grandManual.referralCode,
    });
    const downline1 = await createVerifiedUser({
      fullName: "Manual Deposit Downline 1",
      referralCode: l1Sponsor.referralCode,
    });

    // 1. Admin credits GrandSponsor's Main Available Wallet (+10 USDT) -> immediately qualifies as funded!
    await withSystemContext(async (client) => {
      await adminAdjustUserWallet(client, {
        referenceId: `ADMIN_ADJ:AVAILABLE:${crypto.randomBytes(6).toString("hex")}`,
        userId: grandManual.userId,
        adminUserId: admin.userId,
        walletType: "available",
        operation: "add",
        amount: "10.00",
        reason: "Manual cash deposit credit",
      });
      expect(await hasUserDepositedOrInvested(client, grandManual.userId)).toBe(true);
      expect(await hasUserDepositedOrInvested(client, l1Sponsor.userId)).toBe(false);
    });

    // 2. Admin credits Downline1's Main Available Wallet (+100 USDT) with referral commissions enabled
    const comm1 = await withSystemContext(async (client) => {
      const refId = `ADMIN_ADJ:AVAILABLE:${crypto.randomBytes(6).toString("hex")}`;
      await adminAdjustUserWallet(client, {
        referenceId: refId,
        userId: downline1.userId,
        adminUserId: admin.userId,
        walletType: "available",
        operation: "add",
        amount: "100.00",
        reason: "Manual USDT deposit",
      });
      return distributeDepositReferralCommissions(client, {
        depositorUserId: downline1.userId,
        depositReferenceId: `ADMIN_DEP_COMM:${refId}`,
        depositAmount: "100.00",
        depositSourceLabel: "Admin manual deposit credit",
        actorUserId: admin.userId,
      });
    });

    // L1 was unfunded -> permanently forfeited; GrandSponsor (L2, manual-funded) -> gets 3% = 3.00 USDT
    expect(comm1.creditedCount).toBe(1);
    expect(comm1.forfeitedNoDepositCount).toBe(1);
    expect(Number(comm1.totalCreditedUsdt)).toBeCloseTo(3, 6);

    // 3. Now Admin funds L1 Sponsor (+10 USDT Main Wallet) -> GrandSponsor gets L1 5% = 0.50 USDT,
    //    L1 Sponsor STILL has 0.00 USDT referral balance (earlier forfeited commission never granted!)
    await withSystemContext(async (client) => {
      const refId = `ADMIN_ADJ:AVAILABLE:${crypto.randomBytes(6).toString("hex")}`;
      await adminAdjustUserWallet(client, {
        referenceId: refId,
        userId: l1Sponsor.userId,
        adminUserId: admin.userId,
        walletType: "available",
        operation: "add",
        amount: "10.00",
        reason: "Manual USDT deposit",
      });
      await distributeDepositReferralCommissions(client, {
        depositorUserId: l1Sponsor.userId,
        depositReferenceId: `ADMIN_DEP_COMM:${refId}`,
        depositAmount: "10.00",
        depositSourceLabel: "Admin manual deposit credit",
        actorUserId: admin.userId,
      });
      expect(await hasUserDepositedOrInvested(client, l1Sponsor.userId)).toBe(true);
    });

    // 4. Now Admin credits a second direct Downline2 (+200 USDT) under L1 Sponsor (who is now funded!)
    const downline2 = await createVerifiedUser({
      fullName: "Manual Deposit Downline 2",
      referralCode: l1Sponsor.referralCode,
    });
    const comm2 = await withSystemContext(async (client) => {
      const refId = `ADMIN_ADJ:AVAILABLE:${crypto.randomBytes(6).toString("hex")}`;
      await adminAdjustUserWallet(client, {
        referenceId: refId,
        userId: downline2.userId,
        adminUserId: admin.userId,
        walletType: "available",
        operation: "add",
        amount: "200.00",
        reason: "Manual USDT deposit",
      });
      return distributeDepositReferralCommissions(client, {
        depositorUserId: downline2.userId,
        depositReferenceId: `ADMIN_DEP_COMM:${refId}`,
        depositAmount: "200.00",
        depositSourceLabel: "Admin manual deposit credit",
        actorUserId: admin.userId,
      });
    });

    expect(comm2.creditedCount).toBe(2);
    expect(comm2.forfeitedNoDepositCount).toBe(0);

    const finalBalances = await withSystemContext(async (client) => {
      const l1W = await client.query<{ referral_balance: string }>(
        `SELECT referral_balance::text FROM public.wallets WHERE user_id = $1 AND currency = 'USDT'`,
        [l1Sponsor.userId]
      );
      const grandW = await client.query<{ referral_balance: string }>(
        `SELECT referral_balance::text FROM public.wallets WHERE user_id = $1 AND currency = 'USDT'`,
        [grandManual.userId]
      );
      const recon = await runLedgerReconciliation(client);
      return {
        l1Ref: Number(l1W.rows[0]?.referral_balance ?? "0"),
        grandRef: Number(grandW.rows[0]?.referral_balance ?? "0"),
        ledgerInvariantMatched: recon.ledgerInvariantMatched,
        walletParityMatched: recon.walletParityMatched,
      };
    });

    // L1 earned 5% of 200 = 10.00 USDT (still never got the earlier 5% of 100)
    expect(finalBalances.l1Ref).toBeCloseTo(10, 6);
    // GrandSponsor earned 3.00 (L2 of 100) + 0.50 (L1 of 10) + 6.00 (L2 of 200) = 9.50 USDT
    expect(finalBalances.grandRef).toBeCloseTo(9.5, 6);
    expect(finalBalances.ledgerInvariantMatched).toBe(true);
    expect(finalBalances.walletParityMatched).toBe(true);
  });
});
