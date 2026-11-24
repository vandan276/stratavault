import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import * as OTPAuth from "otpauth";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closePool, withSystemContext, withUserContext } from "@/lib/db/pool";
import { registerUser, verifyEmailToken, beginTotpSetup, enableTotpForUser } from "@/lib/auth/service";
import { assertPermission } from "@/lib/auth/rbac";
import type { AuthenticatedSession } from "@/lib/auth/session";
import { checkRateLimit, clearRateLimitForTesting } from "@/lib/security/rate-limit";
import {
  createDraftInvestmentProduct,
  matureInvestmentPosition,
  postApprovedDistribution,
  recordProductGovernanceApproval,
  submitInvestmentApplication,
} from "@/lib/investments/service";
import {
  accrueReferralRewardsForRevenueEvent,
  approveAndCreditReferralReward,
  configureReferralLevelGovernance,
  getUserReferralDashboard,
} from "@/lib/referrals/service";
import {
  addAllowlistedWithdrawalAddress,
  adminReviewWithdrawal,
  settleApprovedWithdrawal,
  submitWithdrawalRequest,
} from "@/lib/withdrawals/service";
import {
  getSystemLedgerAccountId,
  getUserLedgerAccountId,
  lockAndAdjustWallet,
  postLedgerTransaction,
  recordVerifiedFundingPoolInjection,
} from "@/lib/ledger/engine";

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

beforeAll(() => {
  loadTestEnv();
});

afterAll(async () => {
  await closePool();
});

describe("Phase 6 & 7 — Compliance Gates, Investments, Referrals, Withdrawals & RBAC Security", () => {
  it("prevents activating draft 7% product without Legal & Financial approvals, and blocks unfunded distributions", async () => {
    const admin = await registerUser(
      {
        fullName: "Compliance Admin",
        email: `comp-${crypto.randomUUID()}@example.com`,
        phoneNumber: "+12025550188",
        country: "US",
        password: "AdminPassword123!",
        confirmPassword: "AdminPassword123!",
        referralCode: "",
      },
      { ipAddress: "127.0.0.1", userAgent: "vitest", allowRootRegistration: true }
    );
    await verifyEmailToken(admin.devVerificationToken!);

    // Verify the seeded SV-DRAFT-20D-CONCEPT cannot be activated directly
    const draftId = await withSystemContext(async (client) => {
      const r = await client.query<{ id: string }>(
        `SELECT id FROM public.investment_products WHERE code = 'SV-DRAFT-20D-CONCEPT'`
      );
      return r.rows[0]!.id;
    });

    await expect(
      recordProductGovernanceApproval({
        productId: draftId,
        adminUserId: admin.userId,
        approvalType: "activate",
      })
    ).rejects.toThrow(/cannot be activated/i);

    // Even direct DB activation without legal_approved=true violates CHECK constraint
    await expect(
      withSystemContext(async (client) => {
        await client.query(
          `UPDATE public.investment_products SET is_active = TRUE, status = 'active' WHERE id = $1`,
          [draftId]
        );
      })
    ).rejects.toThrow(/investment_product_approval_gate/i);

    // Create a compliant approved test product and test full investment + distribution flow
    const prodCode = `SV-TEST-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const created = await createDraftInvestmentProduct(admin.userId, {
      code: prodCode,
      name: "Audited Liquidity Strategy",
      description: "Test strategy backed strictly by verified revenue pools.",
      minimumInvestment: "100",
      maximumInvestment: "5000",
      durationDays: 10,
      distributionFrequency: "daily",
      proposedRatePercent: "0.25",
      approvedReturnMethodology: "Audited external revenue share",
      riskClassification: "moderate",
      principalRepaymentPolicy: "at_maturity",
      eligibleJurisdictions: ["ALL_ALLOWED"],
      excludedJurisdictions: ["KP", "IR", "SY", "CU", "RU"],
      disclosureDocumentTitle: "Audited Disclosure",
      disclosureDocumentText: "Returns are variable and never guaranteed.",
    });

    await recordProductGovernanceApproval({
      productId: created.productId,
      adminUserId: admin.userId,
      approvalType: "legal",
      approvalRef: "LEGAL-TEST-01",
    });
    await recordProductGovernanceApproval({
      productId: created.productId,
      adminUserId: admin.userId,
      approvalType: "financial_and_funding",
      approvalRef: "FIN-TEST-01",
      fundingSourcePolicy: "Verified External Yield Pool",
    });
    await recordProductGovernanceApproval({
      productId: created.productId,
      adminUserId: admin.userId,
      approvalType: "activate",
    });

    // Provision KYC verified + 1000 USDT balance on a client user
    const investor = await registerUser(
      {
        fullName: "Verified Investor",
        email: `inv-${crypto.randomUUID()}@example.com`,
        phoneNumber: "+12025550189",
        country: "US",
        password: "InvestorPassword123!",
        confirmPassword: "InvestorPassword123!",
        referralCode: "",
      },
      { ipAddress: "127.0.0.1", userAgent: "vitest", allowRootRegistration: true }
    );
    await verifyEmailToken(investor.devVerificationToken!);

    await withSystemContext(async (client) => {
      await client.query(`UPDATE public.user_profiles SET kyc_status = 'verified' WHERE user_id = $1`, [
        investor.userId,
      ]);
      const treasuryAcc = await getSystemLedgerAccountId(client, "platform_treasury_bep20");
      const availAcc = await getUserLedgerAccountId(client, investor.userId, "user_available");
      await lockAndAdjustWallet(client, investor.userId, "USDT", { availableDelta: "1000" });
      await postLedgerTransaction(client, {
        referenceId: `SEED_DEP:${investor.userId}`,
        userId: investor.userId,
        transactionType: "deposit_credited",
        amount: "1000",
        description: "Test verified deposit",
        legs: [
          { accountId: treasuryAcc, entryType: "DEBIT", amount: "1000" },
          { accountId: availAcc, userId: investor.userId, entryType: "CREDIT", amount: "1000" },
        ],
      });
    });

    // Must require disclosure acceptance
    await expect(
      submitInvestmentApplication(investor.userId, {
        productId: created.productId,
        amount: "500",
        disclosureAccepted: false,
      })
    ).rejects.toThrow(/Disclosure/i);

    const app = await submitInvestmentApplication(investor.userId, {
      productId: created.productId,
      amount: "500",
      disclosureAccepted: true,
    });
    expect(app.status).toBe("approved");
    expect(app.positionId).toBeTruthy();

    // Inject huge distribution attempt exceeding pool balance -> must fail (no principal recycling!)
    await expect(
      postApprovedDistribution({
        positionId: app.positionId,
        amount: "999999999",
        fundingSourceReference: "UNFUNDED-TEST",
        adminUserId: admin.userId,
      })
    ).rejects.toThrow(/Insufficient verified external funding balance/i);

    // Inject verified yield funding pool and post 1.25 USDT distribution
    await withSystemContext(async (client) => {
      await recordVerifiedFundingPoolInjection(client, {
        referenceId: `YIELD_POOL:${crypto.randomUUID()}`,
        poolCategory: "platform_yield_funding_pool",
        amount: "100",
        fundingSourceReference: "AUDITED-REVENUE-Q4",
        adminUserId: admin.userId,
      });
    });

    const distRes = await postApprovedDistribution({
      positionId: app.positionId,
      amount: "1.25",
      fundingSourceReference: "AUDITED-REVENUE-Q4",
      adminUserId: admin.userId,
    });
    expect(distRes.distributionId).toBeTruthy();

    const matRes = await matureInvestmentPosition({
      positionId: app.positionId,
      adminUserId: admin.userId,
    });
    expect(matRes.status).toBe("matured");

    // Pause test product so default public registry remains clean
    await recordProductGovernanceApproval({
      productId: created.productId,
      adminUserId: admin.userId,
      approvalType: "pause",
      reason: "Test cleanup",
    });
  });

  it("enforces referral governance, zero PII leakage in 7-level tree, and full withdrawal 2FA + hold + settlement", async () => {
    // Ensure level 1 starts in clean inactive/unapproved state before testing gate
    await withSystemContext(async (client) => {
      await client.query(
        `UPDATE public.referral_levels
         SET is_active = FALSE, approved_percentage = 0, legal_approved = FALSE,
             legal_approval_ref = NULL, funding_source_verified = FALSE
         WHERE level = 1`
      );
    });
    const sponsor = await registerUser(
      {
        fullName: "Sponsor Private Name",
        email: `sponsor-${crypto.randomUUID()}@example.com`,
        phoneNumber: "+12025550191",
        country: "GB",
        password: "SponsorPassword123!",
        confirmPassword: "SponsorPassword123!",
        referralCode: "",
      },
      { ipAddress: "127.0.0.1", userAgent: "vitest", allowRootRegistration: true }
    );
    await verifyEmailToken(sponsor.devVerificationToken!);

    const downline = await registerUser(
      {
        fullName: "Secret Downline Identity",
        email: `secret-downline-${crypto.randomUUID()}@example.com`,
        phoneNumber: "+447700900123",
        country: "GB",
        password: "DownlinePassword123!",
        confirmPassword: "DownlinePassword123!",
        referralCode: sponsor.referralCode,
      },
      { ipAddress: "127.0.0.1", userAgent: "vitest" }
    );
    await verifyEmailToken(downline.devVerificationToken!);

    // Verify 7-level dashboard hides downline PII (name/email/phone)
    const refDash = await getUserReferralDashboard(sponsor.userId);
    expect(refDash.directReferrals).toBe(1);
    const serialized = JSON.stringify(refDash);
    expect(serialized).not.toContain("Secret Downline Identity");
    expect(serialized).not.toContain("secret-downline-");
    expect(serialized).not.toContain("+447700900123");

    // Referral level activation requires legal & funding attestation
    await expect(
      configureReferralLevelGovernance({
        level: 1,
        approvedPercentage: "2.00",
        isActive: true,
        adminUserId: sponsor.userId,
      })
    ).rejects.toThrow(/cannot be activated without/i);

    await configureReferralLevelGovernance({
      level: 1,
      approvedPercentage: "2.00",
      isActive: true,
      legalApprovalRef: "REF-LEGAL-01",
      fundingSourceDescription: "Audited platform fee revenue",
      adminUserId: sponsor.userId,
    });

    await withSystemContext(async (client) => {
      await recordVerifiedFundingPoolInjection(client, {
        referenceId: `REF_POOL:${crypto.randomUUID()}`,
        poolCategory: "platform_referral_funding_pool",
        amount: "50",
        fundingSourceReference: "FEE-REVENUE-POOL",
        adminUserId: sponsor.userId,
      });
      // Sponsor must have deposited/invested to be eligible for referral commission
      const treasuryAcc = await getSystemLedgerAccountId(client, "platform_treasury_bep20");
      const availAcc = await getUserLedgerAccountId(client, sponsor.userId, "user_available");
      await lockAndAdjustWallet(client, sponsor.userId, "USDT", { availableDelta: "100" });
      await postLedgerTransaction(client, {
        referenceId: `SPONSOR_DEP:${sponsor.userId}`,
        userId: sponsor.userId,
        transactionType: "deposit_credited",
        amount: "100",
        description: "Sponsor qualifying deposit",
        legs: [
          { accountId: treasuryAcc, entryType: "DEBIT", amount: "100" },
          { accountId: availAcc, userId: sponsor.userId, entryType: "CREDIT", amount: "100" },
        ],
      });
    });

    const accrued = await accrueReferralRewardsForRevenueEvent({
      sourceUserId: downline.userId,
      activityReferenceId: `FEE_EVT:${crypto.randomUUID()}`,
      activityType: "approved_platform_fee_share",
      eligibleRevenueAmount: "100",
      fundingSourceReference: "FEE-REVENUE-POOL",
      adminUserId: sponsor.userId,
    });
    expect(accrued.accruedCount).toBe(1);

    // Matching qualification gate blocks payout until sponsor adds 1 additional eligible direct referral
    await expect(
      approveAndCreditReferralReward({
        rewardId: accrued.rewardIds![0]!,
        adminUserId: sponsor.userId,
        decision: "approve_and_credit",
      })
    ).rejects.toThrow(/Matching qualification/i);

    const secondDirect = await registerUser(
      {
        fullName: "Second Qualifying Direct",
        email: `second-direct-${crypto.randomUUID()}@example.com`,
        phoneNumber: "+447700900456",
        country: "GB",
        password: "DownlinePassword123!",
        confirmPassword: "DownlinePassword123!",
        referralCode: sponsor.referralCode,
      },
      { ipAddress: "127.0.0.1", userAgent: "vitest" }
    );
    await verifyEmailToken(secondDirect.devVerificationToken!);

    const creditedReward = await approveAndCreditReferralReward({
      rewardId: accrued.rewardIds![0]!,
      adminUserId: sponsor.userId,
      decision: "approve_and_credit",
    });
    expect(creditedReward.status).toBe("credited");

    // Cleanly reset level 1 back to inactive/unapproved so seeded state stays clean
    await withSystemContext(async (client) => {
      await client.query(
        `UPDATE public.referral_levels
         SET is_active = FALSE, approved_percentage = 0, legal_approved = FALSE,
             legal_approval_ref = NULL, funding_source_verified = FALSE
         WHERE level = 1`
      );
    });

    // Withdrawal 2FA + allowlist + cooling-off + hold + reject release + approve & settle
    const totpEnrollment = await beginTotpSetup(downline.userId, downline.email);
    const totp = new OTPAuth.TOTP({
      issuer: process.env.MFA_ISSUER || "Royalty 7",
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(totpEnrollment.secretBase32),
    });

    await withSystemContext(async (client) => {
      const sRes = await client.query<{ id: string }>(
        `INSERT INTO public.user_sessions (user_id, token_hash, mfa_verified, is_active, expires_at)
         VALUES ($1, $2, FALSE, TRUE, NOW() + INTERVAL '1 hour') RETURNING id`,
        [downline.userId, crypto.randomBytes(16).toString("hex")]
      );
      await enableTotpForUser(downline.userId, sRes.rows[0]!.id, totp.generate());
      await client.query(`UPDATE public.user_profiles SET kyc_status = 'verified' WHERE user_id = $1`, [
        downline.userId,
      ]);
      // Seed 300 USDT of withdrawable profit into the ROI Wallet (principal is non-refundable)
      const yieldPoolAcc = await getSystemLedgerAccountId(client, "platform_yield_funding_pool");
      const roiAcc = await getUserLedgerAccountId(client, downline.userId, "user_roi_wallet");
      await recordVerifiedFundingPoolInjection(client, {
        referenceId: `WD_YIELD_POOL:${downline.userId}`,
        poolCategory: "platform_yield_funding_pool",
        amount: "300",
        fundingSourceReference: "TEST-TRADING-PROFIT",
        adminUserId: downline.userId,
      });
      await lockAndAdjustWallet(client, downline.userId, "USDT", { roiDelta: "300" });
      await postLedgerTransaction(client, {
        referenceId: `WD_SEED:${downline.userId}`,
        userId: downline.userId,
        transactionType: "distribution_payout",
        amount: "300",
        description: "Withdrawal test ROI profit",
        legs: [
          { accountId: yieldPoolAcc, entryType: "DEBIT", amount: "300" },
          { accountId: roiAcc, userId: downline.userId, entryType: "CREDIT", amount: "300" },
        ],
      });
    });

    const destAddr = "0x55d398326f99059fF775485246999027B3197955";
    const allow = await addAllowlistedWithdrawalAddress({
      userId: downline.userId,
      network: "BEP20",
      address: destAddr,
      label: "Cold Vault",
      totpCode: totp.generate(),
    });

    // Newly allowlisted address must reject due to cooling-off window
    await expect(
      submitWithdrawalRequest({
        userId: downline.userId,
        network: "BEP20",
        amount: "100",
        destinationAddress: destAddr,
        totpCode: totp.generate(),
      })
    ).rejects.toThrow(/cooling-off/i);

    // Advance cooling_off_until in DB for test and verify withdrawal hold -> reject -> approve -> settle
    await withSystemContext(async (client) => {
      await client.query(
        `UPDATE public.wallet_addresses SET cooling_off_until = NOW() - INTERVAL '1 hour' WHERE id = $1`,
        [allow.addressId]
      );
    });

    // Deposits/principal (Main wallet) are non-refundable and cannot be withdrawn
    await expect(
      submitWithdrawalRequest({
        userId: downline.userId,
        network: "BEP20",
        amount: "100",
        destinationAddress: destAddr,
        totpCode: totp.generate(),
        sourceWallet: "available",
      })
    ).rejects.toThrow(/non-refundable/i);

    const wd1 = await submitWithdrawalRequest({
      userId: downline.userId,
      network: "BEP20",
      amount: "200",
      destinationAddress: destAddr,
      totpCode: totp.generate(),
    });

    // Attempting second withdrawal of 200 (only 100 left available; 200 is restricted) must fail!
    await expect(
      submitWithdrawalRequest({
        userId: downline.userId,
        network: "BEP20",
        amount: "200",
        destinationAddress: destAddr,
        totpCode: totp.generate(),
      })
    ).rejects.toThrow(/Insufficient/i);

    // Reject wd1 -> releases 200 back to available
    await adminReviewWithdrawal({
      withdrawalId: wd1.withdrawalId,
      adminUserId: sponsor.userId,
      decision: "reject",
      reason: "Test rejection release",
    });

    // Submit wd2 for 100, verify 0% withdrawal fee, approve & settle
    const wd2 = await submitWithdrawalRequest({
      userId: downline.userId,
      network: "BEP20",
      amount: "100",
      destinationAddress: destAddr,
      totpCode: totp.generate(),
    });
    expect(wd2.feeAmount).toBe("0");
    expect(wd2.netAmount).toBe("100");

    await adminReviewWithdrawal({
      withdrawalId: wd2.withdrawalId,
      adminUserId: sponsor.userId,
      decision: "approve",
      reason: "Approved for settlement",
    });

    const settled = await settleApprovedWithdrawal({
      withdrawalId: wd2.withdrawalId,
      adminUserId: sponsor.userId,
      mode: "manual_verified_hash",
      txHash: "0x" + crypto.randomBytes(32).toString("hex"),
    });
    expect(settled.status).toBe("Completed");
  });

  it("enforces strict RBAC permission matrix and rate limiting", () => {
    const auditorSession: AuthenticatedSession = {
      sessionId: "s1",
      userId: "u1",
      email: "auditor@stratavault.local",
      fullName: "Auditor",
      status: "active",
      emailVerified: true,
      mfaEnabled: true,
      mfaVerified: true,
      kycStatus: "verified",
      countryCode: "US",
      jurisdictionStatus: "allowed",
      roles: ["auditor"],
      permissions: ["users.read", "ledger.read", "reports.export", "audit.read"],
      primaryRole: "auditor",
    };

    expect(() => assertPermission(auditorSession, "ledger.read")).not.toThrow();
    expect(() => assertPermission(auditorSession, "withdrawals.approve")).toThrow(/Access denied/i);
    expect(() => assertPermission(auditorSession, "settings.manage")).toThrow(/Access denied/i);

    clearRateLimitForTesting();
    expect(checkRateLimit("test-ip", 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit("test-ip", 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit("test-ip", 2, 60_000).allowed).toBe(false);
  });

  it("prevents standard users from accessing admin-only audit_logs via PostgreSQL RLS", async () => {
    const regular = await registerUser(
      {
        fullName: "Regular RLS Client",
        email: `rls-${crypto.randomUUID()}@example.com`,
        phoneNumber: "+12025550199",
        country: "CA",
        password: "RegularPassword123!",
        confirmPassword: "RegularPassword123!",
        referralCode: "",
      },
      { ipAddress: "127.0.0.1", userAgent: "vitest", allowRootRegistration: true }
    );

    await withUserContext(regular.userId, "user", async (client) => {
      const audits = await client.query(`SELECT id FROM public.audit_logs`);
      expect(audits.rows.length).toBe(0);
      const adminActs = await client.query(`SELECT id FROM public.admin_actions`);
      expect(adminActs.rows.length).toBe(0);
    });
  });
});
