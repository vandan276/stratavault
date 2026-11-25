import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closePool, withSystemContext } from "@/lib/db/pool";
import { registerUser, verifyEmailToken } from "@/lib/auth/service";
import {
  getSystemLedgerAccountId,
  getUserLedgerAccountId,
  lockAndAdjustWallet,
  postLedgerTransaction,
  recordVerifiedFundingPoolInjection,
} from "@/lib/ledger/engine";
import { verifyBep20UsdtBeneficiaryAddress } from "@/lib/bep20-gateway/address-verifier";
import {
  deriveBep20WithdrawalRelayAddress,
  deriveBep20SessionAddress,
} from "@/lib/bep20-gateway/hd-wallet";
import {
  requestWithdrawalEmailOtp,
  saveVerifiedBeneficiaryAddress,
} from "@/lib/withdrawals/otp";
import {
  adminReviewWithdrawal,
  submitVerifiedOtpBep20Withdrawal,
} from "@/lib/withdrawals/service";
import {
  checkBep20WithdrawalOnChain,
  executeTwoHopBep20Withdrawal,
  finalizeConfirmedBep20Withdrawal,
  getWithdrawalPayoutView,
  toClientSafePayoutView,
} from "@/lib/bep20-gateway/withdrawal-payout";
import { buildWithdrawalOtpEmail } from "@/lib/notifications/email";
import { resetEnvCacheForTesting } from "@/lib/env";

const TEST_MNEMONIC =
  "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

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
  process.env.HD_WALLET_MNEMONIC = TEST_MNEMONIC;
  process.env.MASTER_SWEEP_WALLET_ADDRESS = "0x8894E0a0c962CB723c1976a4421c95949bE2D4E3";
  delete process.env.RESEND_API_KEY;
  delete process.env.SMTP_HOST;
  resetEnvCacheForTesting();
}

beforeAll(() => {
  loadTestEnv();
});

afterAll(async () => {
  await closePool();
});

describe("Automated BEP-20 2-Hop Withdrawal, BscScan Beneficiary Verification & Email OTP", () => {
  it("blocks non-BEP20 (TRC-20), malformed, zero/burn, and USDT token contract addresses", async () => {
    const trc = await verifyBep20UsdtBeneficiaryAddress("TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t");
    expect(trc.valid).toBe(false);
    expect(trc.code).toBe("UNSUPPORTED_NETWORK");

    const bad = await verifyBep20UsdtBeneficiaryAddress("not-a-wallet-address");
    expect(bad.valid).toBe(false);
    expect(bad.code).toBe("INVALID_FORMAT");

    const burn = await verifyBep20UsdtBeneficiaryAddress(
      "0x000000000000000000000000000000000000dEaD"
    );
    expect(burn.valid).toBe(false);
    expect(burn.code).toBe("BURN_ADDRESS");

    const usdtContract = await verifyBep20UsdtBeneficiaryAddress(
      "0x55d398326f99059fF775485246999027B3197955"
    );
    expect(usdtContract.valid).toBe(false);
    expect(usdtContract.code).toBe("TOKEN_CONTRACT_ADDRESS");
  });

  it("derives isolated BIP-44 withdrawal relay branch m/44'/60'/0'/1/{i} separate from deposit branch 0", () => {
    const dep1 = deriveBep20SessionAddress(1);
    const rel1 = deriveBep20WithdrawalRelayAddress(1);
    const rel2 = deriveBep20WithdrawalRelayAddress(2);

    expect(rel1.derivationPath).toBe("m/44'/60'/0'/1/1");
    expect(rel1.relayAddress).not.toBe(dep1.depositAddress);
    expect(rel1.relayAddress).not.toBe(rel2.relayAddress);
  });

  it("renders a clean corporate Withdrawal OTP email with OTP code and BscScan destination link", () => {
    const email = buildWithdrawalOtpEmail({
      to: "client@example.com",
      fullName: "Test Client",
      otpCode: "847291",
      amountUsdt: "100.00",
      sourceWalletLabel: "ROI Wallet (Trading Profits)",
      destinationAddress: "0x8894E0a0c962CB723c1976a4421c95949bE2D4E3",
      beneficiaryLabel: "Binance Main",
      bscScanUrl: "https://bscscan.com/address/0x8894E0a0c962CB723c1976a4421c95949bE2D4E3",
      expiresMinutes: 10,
    });

    expect(email.subject).toContain("847291");
    expect(email.text).toContain("847291");
    expect(email.text).toContain("100.00 USDT");
    expect(email.html).toContain("847291");
    expect(email.html).toContain("bscscan.com/address/0x8894E0a0c962CB723c1976a4421c95949bE2D4E3");
  });

  it("enforces beneficiary saving, Email OTP parameter binding, unique relay wallet derivation, and atomic on-chain finality settlement", async () => {
    const user = await registerUser(
      {
        fullName: "Auto Withdraw Tester",
        email: `autowd-${crypto.randomUUID()}@example.com`,
        phoneNumber: "+12025550177",
        country: "US",
        password: "WithdrawPassword123!",
        confirmPassword: "WithdrawPassword123!",
        referralCode: "",
      },
      { ipAddress: "127.0.0.1", userAgent: "vitest", allowRootRegistration: true }
    );
    await verifyEmailToken(user.devVerificationToken!);

    // Seed 200 USDT profit into ROI Wallet
    await withSystemContext(async (client) => {
      const yieldPoolAcc = await getSystemLedgerAccountId(client, "platform_yield_funding_pool");
      const roiAcc = await getUserLedgerAccountId(client, user.userId, "user_roi_wallet");
      await recordVerifiedFundingPoolInjection(client, {
        referenceId: `AUTOWD_POOL:${user.userId}`,
        poolCategory: "platform_yield_funding_pool",
        amount: "200",
        fundingSourceReference: "TEST-AUTO-WD-YIELD",
        adminUserId: user.userId,
      });
      await lockAndAdjustWallet(client, user.userId, "USDT", { roiDelta: "200" });
      await postLedgerTransaction(client, {
        referenceId: `AUTOWD_SEED:${user.userId}`,
        userId: user.userId,
        transactionType: "distribution_payout",
        amount: "200",
        description: "Test ROI balance for auto withdrawal",
        legs: [
          { accountId: yieldPoolAcc, entryType: "DEBIT", amount: "200" },
          { accountId: roiAcc, userId: user.userId, entryType: "CREDIT", amount: "200" },
        ],
      });
    });

    const beneficiaryAddr = "0x8894E0a0c962CB723c1976a4421c95949bE2D4E3";
    const mockVerified = {
      valid: true,
      normalizedAddress: beneficiaryAddr,
      network: "BEP20" as const,
      tier: "usdt_bep20_verified" as const,
      isContract: false,
      isTokenContract: false,
      tokenSymbol: null,
      usdtBalance: "1441.00",
      bnbBalance: "2.50",
      txCount: 120,
      hasUsdtHistory: true,
      bscScanUrl: `https://bscscan.com/address/${beneficiaryAddr}`,
      code: "VERIFIED_USDT_BEP20" as const,
      reason: "Verified USDT (BEP-20) address on BNB Smart Chain / BscScan.",
      checkedAt: new Date().toISOString(),
    };

    // 1. Save verified beneficiary
    const saved = await saveVerifiedBeneficiaryAddress(
      { userId: user.userId, address: beneficiaryAddr, label: "My Binance BEP-20" },
      { preVerified: mockVerified }
    );
    expect(saved.beneficiary.bscscanVerified).toBe(true);
    expect(saved.beneficiary.label).toBe("My Binance BEP-20");

    // 2. Request Email OTP for 50 USDT
    const otpReq = await requestWithdrawalEmailOtp(
      {
        userId: user.userId,
        sourceWallet: "roi",
        amount: "50",
        destinationAddress: beneficiaryAddr,
        beneficiaryLabel: "My Binance BEP-20",
      },
      { preVerified: mockVerified }
    );
    expect(otpReq.otpId).toBeTruthy();
    expect(otpReq.devOtpCode).toMatch(/^\d{6}$/);

    // 3. Reject wrong OTP code
    await expect(
      submitVerifiedOtpBep20Withdrawal(
        {
          userId: user.userId,
          sourceWallet: "roi",
          amount: "50",
          destinationAddress: beneficiaryAddr,
          otpId: otpReq.otpId,
          otpCode: otpReq.devOtpCode === "000000" ? "111111" : "000000",
        },
        { skipBscScanCheck: true, skipOnChainBroadcast: true }
      )
    ).rejects.toThrow(/Incorrect email OTP/i);

    // 4. Reject tampered amount after OTP was issued
    await expect(
      submitVerifiedOtpBep20Withdrawal(
        {
          userId: user.userId,
          sourceWallet: "roi",
          amount: "100",
          destinationAddress: beneficiaryAddr,
          otpId: otpReq.otpId,
          otpCode: otpReq.devOtpCode!,
        },
        { skipBscScanCheck: true, skipOnChainBroadcast: true }
      )
    ).rejects.toThrow(/details changed/i);

    // 5. Submit with valid OTP -> locks 50 USDT, derives unique BIP-44 relay address,
    //    and enters Processing immediately for automatic 2-hop payout (no Super Admin approval required!)
    const wd = await submitVerifiedOtpBep20Withdrawal(
      {
        userId: user.userId,
        sourceWallet: "roi",
        amount: "50",
        destinationAddress: beneficiaryAddr,
        otpId: otpReq.otpId,
        otpCode: otpReq.devOtpCode!,
      },
      { skipBscScanCheck: true, skipOnChainBroadcast: true }
    );
    expect(wd.status).toBe("Processing");
    expect(wd.estimatedCreditWindow).toBe("1–3 minutes");
    expect(wd.payout).toBeTruthy();
    expect(wd.payout!.relayDerivationPath).toMatch(/^m\/44'\/60'\/0'\/1\/\d+$/);
    expect(wd.payout!.status).toBe("PENDING");
    expect(wd.payout!.withdrawalStatus).toBe("Processing");
    expect(wd.payout!.masterTxHash).toBeNull();
    expect(wd.payout!.userTxHash).toBeNull();

    // 5b. Read-only 10s BscScan poller NEVER broadcasts a new transaction on its own
    const pollBeforeBroadcast = await checkBep20WithdrawalOnChain(wd.withdrawalId);
    expect(pollBeforeBroadcast?.status).toBe("PENDING");
    expect(pollBeforeBroadcast?.withdrawalStatus).toBe("Processing");
    expect(pollBeforeBroadcast?.userTxHash).toBeNull();

    // 5c. When BEP20_AUTO_WITHDRAWAL_ENABLED=false, executeTwoHop cleanly pauses without throwing
    process.env.BEP20_AUTO_WITHDRAWAL_ENABLED = "false";
    resetEnvCacheForTesting();
    const execDisabled = await executeTwoHopBep20Withdrawal(wd.withdrawalId);
    expect(execDisabled?.status).toBe("PENDING");
    expect(execDisabled?.withdrawalStatus).toBe("Processing");
    delete process.env.BEP20_AUTO_WITHDRAWAL_ENABLED;
    resetEnvCacheForTesting();

    // 6. Reject OTP replay
    await expect(
      submitVerifiedOtpBep20Withdrawal(
        {
          userId: user.userId,
          sourceWallet: "roi",
          amount: "50",
          destinationAddress: beneficiaryAddr,
          otpId: otpReq.otpId,
          otpCode: otpReq.devOtpCode!,
        },
        { skipBscScanCheck: true, skipOnChainBroadcast: true }
      )
    ).rejects.toThrow(/already been used/i);

    // 7. Finalize directly once Hop-2 confirms on BscScan (NO Super Admin approval step needed!)
    //    -> atomically settles ledger & decrements restricted balance
    const mockTxHash = "0x" + crypto.randomBytes(32).toString("hex");
    await finalizeConfirmedBep20Withdrawal({
      withdrawalId: wd.withdrawalId,
      payoutId: wd.payout!.id,
      txHash: mockTxHash,
      blockNumber: 45_000_000,
      confirmations: 15,
    });

    const finalPayout = await getWithdrawalPayoutView(wd.withdrawalId, user.userId);
    expect(finalPayout?.status).toBe("COMPLETED");
    expect(finalPayout?.withdrawalStatus).toBe("Completed");
    expect(finalPayout?.confirmations).toBe(15);

    // 7b. Privacy Check: Client-safe view MUST NEVER expose Master Wallet, Relay Wallet, Hop-1 TX, or error logs
    const safeClientView = toClientSafePayoutView(finalPayout!);
    const safeJson = JSON.stringify(safeClientView);
    expect(safeJson).not.toContain("masterWallet");
    expect(safeJson).not.toContain("masterTxHash");
    expect(safeJson).not.toContain("relayAddress");
    expect(safeJson).not.toContain("gasTxHash");
    expect(safeJson).not.toContain(finalPayout!.relayAddress);
    expect(safeClientView.stage).toBe("completed");
    expect(safeClientView.txHash).toBe(mockTxHash);

    const walletAfter = await withSystemContext(async (client) => {
      const r = await client.query<{ roi_balance: string; restricted_balance: string }>(
        `SELECT roi_balance::text, restricted_balance::text FROM public.wallets WHERE user_id = $1 AND currency = 'USDT'`,
        [user.userId]
      );
      return r.rows[0]!;
    });
    expect(Number(walletAfter.roi_balance)).toBe(150);
    expect(Number(walletAfter.restricted_balance)).toBe(0);

    // 8. Verify Super Admin Cancel & Refund (before broadcast) still returns full funds to user's ROI wallet
    const otpReq2 = await requestWithdrawalEmailOtp(
      {
        userId: user.userId,
        sourceWallet: "roi",
        amount: "20",
        destinationAddress: beneficiaryAddr,
        beneficiaryLabel: "My Binance BEP-20",
      },
      { preVerified: mockVerified }
    );
    const wd2 = await submitVerifiedOtpBep20Withdrawal(
      {
        userId: user.userId,
        sourceWallet: "roi",
        amount: "20",
        destinationAddress: beneficiaryAddr,
        otpId: otpReq2.otpId,
        otpCode: otpReq2.devOtpCode!,
      },
      { skipBscScanCheck: true, skipOnChainBroadcast: true }
    );
    expect(wd2.status).toBe("Processing");

    const rejected = await adminReviewWithdrawal({
      withdrawalId: wd2.withdrawalId,
      adminUserId: user.userId,
      decision: "reject",
      reason: "Cancelled before broadcast & refunded to user wallet",
    });
    expect(rejected.status).toBe("Rejected");

    const walletRefunded = await withSystemContext(async (client) => {
      const r = await client.query<{ roi_balance: string; restricted_balance: string }>(
        `SELECT roi_balance::text, restricted_balance::text FROM public.wallets WHERE user_id = $1 AND currency = 'USDT'`,
        [user.userId]
      );
      return r.rows[0]!;
    });
    expect(Number(walletRefunded.roi_balance)).toBe(150);
    expect(Number(walletRefunded.restricted_balance)).toBe(0);
  });
});
