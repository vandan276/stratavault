import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { HDNodeWallet, Interface } from "ethers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closePool, withSystemContext } from "@/lib/db/pool";
import {
  decodeBase58Check,
  deriveHdDepositAddress,
  isValidBep20Address,
  isValidExtendedPublicKey,
  isValidTrc20Address,
} from "@/lib/blockchain/address";
import { generateDepositQrDataUrl } from "@/lib/gateway/qrcode";
import { updateGatewayNetworkConfig } from "@/lib/gateway/networks";
import { importCustodyPoolAddresses } from "@/lib/gateway/address-manager";
import {
  adminResolveGatewayDepositReview,
  createGatewayDepositRequest,
  expireStaleDepositRequests,
} from "@/lib/gateway/processor";
import {
  syncNetworkBlockListener,
  verifyAndProgressGatewayDeposit,
} from "@/lib/gateway/listener";
import { adminAdjustUserWallet, runLedgerReconciliation } from "@/lib/ledger/engine";
import {
  createDraftInvestmentProduct,
  generateBusinessDayScheduleDates,
  isWeekendUtc,
  recordProductGovernanceApproval,
  settleDueDailyRoiDistributions,
  submitInvestmentApplication,
} from "@/lib/investments/service";
import { registerUser, verifyEmailToken } from "@/lib/auth/service";
import { d } from "@/lib/math/decimal";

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

describe("Inbuilt Crypto Payment Gateway (BEP20 Testnet -> TRC20 Adapter -> Listener -> Ledger)", () => {
  it("derives non-custodial BEP20 & TRC20 addresses strictly from xpub and rejects xprv private keys", async () => {
    const mnemonicWallet = HDNodeWallet.createRandom();
    const xpub = mnemonicWallet.neuter().extendedKey;
    const xprv = mnemonicWallet.extendedKey;

    expect(isValidExtendedPublicKey(xpub)).toBe(true);
    expect(isValidExtendedPublicKey(xprv)).toBe(false);
    expect(() => deriveHdDepositAddress(xprv, "BEP20", 1)).toThrow(/private keys prohibited/i);

    const bep0 = deriveHdDepositAddress(xpub, "BEP20", 0);
    const bep1 = deriveHdDepositAddress(xpub, "BEP20", 1);
    expect(isValidBep20Address(bep0.address)).toBe(true);
    expect(isValidBep20Address(bep1.address)).toBe(true);
    expect(bep0.address).not.toBe(bep1.address);

    const trc0 = deriveHdDepositAddress(xpub, "TRC20", 0);
    const trc1 = deriveHdDepositAddress(xpub, "TRC20", 1);
    expect(isValidTrc20Address(trc0.address)).toBe(true);
    expect(isValidTrc20Address(trc1.address)).toBe(true);
    expect(trc0.address).not.toBe(trc1.address);

    const qr = await generateDepositQrDataUrl(bep0.address);
    expect(qr.startsWith("data:image/png;base64,")).toBe(true);

    // Database CHECK constraint also refuses xprv even on direct SQL writes
    await expect(
      withSystemContext(async (client) => {
        await client.query(`UPDATE public.crypto_networks SET hd_xpub = $1 WHERE code = 'BEP20'`, [
          xprv,
        ]);
      })
    ).rejects.toThrow(/check constraint/i);
  });

  it("executes BEP20 listener scanning, reorg recovery, TRC20 contract monitoring, compliance gating & ledger parity", async () => {
    // Save original network settings so test restores clean defaults in finally
    const origNets = await withSystemContext(async (client) => {
      const res = await client.query<{
        code: "BEP20" | "TRC20";
        is_testnet: boolean;
        chain_id: number;
        required_confirmations: number;
        treasury_address: string;
        hd_xpub: string;
      }>(`SELECT code, is_testnet, chain_id, required_confirmations, treasury_address, hd_xpub FROM public.crypto_networks`);
      return res.rows;
    });

    const mnemonicWallet = HDNodeWallet.createRandom();
    const xpub = mnemonicWallet.neuter().extendedKey;
    const usdtBepContract = "0x55d398326f99059fF775485246999027B3197955";
    const usdtTrcContract = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";

    try {
      // Configure HD XPUB on BEP20 & TRC20 (non-custodial public-key derivation)
      await updateGatewayNetworkConfig({
        networkCode: "BEP20",
        isTestnet: true,
        chainId: 97,
        requiredConfirmations: 15,
        hdXpub: xpub,
        contractAddress: usdtBepContract,
        isActive: true,
      });
      await updateGatewayNetworkConfig({
        networkCode: "TRC20",
        isTestnet: true,
        requiredConfirmations: 19,
        hdXpub: xpub,
        contractAddress: usdtTrcContract,
        isActive: true,
      });

      // Reset checkpoints to known test start blocks
      await withSystemContext(async (client) => {
        await client.query(
          `UPDATE public.crypto_block_checkpoints
           SET last_scanned_block = 5000, last_scanned_block_hash = '0xoldhash5000'
           WHERE network_code = 'BEP20'`
        );
        await client.query(
          `UPDATE public.crypto_block_checkpoints
           SET last_scanned_block = 70000, last_scanned_block_hash = 'tronhash70000'
           WHERE network_code = 'TRC20'`
        );
      });

      // Register active KYC/jurisdiction-eligible user
      const user = await registerUser(
        {
          fullName: "Gateway Tester",
          email: `gw-${crypto.randomUUID()}@example.com`,
          phoneNumber: "+12025550188",
          country: "US",
          password: "GatewayPassword123!",
          confirmPassword: "GatewayPassword123!",
          referralCode: "",
        },
        { ipAddress: "127.0.0.1", userAgent: "vitest", allowRootRegistration: true }
      );
      await verifyEmailToken(user.devVerificationToken!);

      // 0. Blank deposit amount must be rejected before generating a deposit address
      await expect(
        createGatewayDepositRequest(user.userId, {
          network: "BEP20",
          expectedAmount: "",
        })
      ).rejects.toThrow(/deposit amount/i);

      // 1. User initiates BEP20 deposit -> gets unique HD address + QR + SV-PAY reference
      const bepInvoice = await createGatewayDepositRequest(user.userId, {
        network: "BEP20",
        expectedAmount: "250.00",
      });
      expect(bepInvoice.paymentReference).toMatch(/^SV-PAY-BEP20-/);
      expect(bepInvoice.isUniquePerUser).toBe(true);
      expect(bepInvoice.addressSource).toBe("hd_xpub");
      expect(bepInvoice.qrDataUrl.startsWith("data:image/png;base64,")).toBe(true);
      expect(bepInvoice.status).toBe("Waiting for Payment");

      // 2. Simulate BEP20 chain reorg at block 5000 + Transfer event detection in block 5002
      const bepTxHash = "0x" + crypto.randomBytes(32).toString("hex");
      const iface = new Interface([
        "event Transfer(address indexed from, address indexed to, uint256 value)",
      ]);
      const encodedBep = iface.encodeEventLog("Transfer", [
        "0x2222222222222222222222222222222222222222",
        bepInvoice.depositAddress,
        BigInt("250000000000000000000"), // 250 USDT
      ]);

      let bscHead = 5005; // 5005 - 5002 + 1 = 4 confirmations (< 15 -> Confirming)
      const mockBep20 = {
        async getBlockNumber() {
          return bscHead;
        },
        async getBlockTimestamp() {
          return new Date("2026-11-18T10:00:00Z");
        },
        async getBlockHash(blockNum: number) {
          // Block 5000 hash intentionally changed to trigger reorg detection!
          if (blockNum === 5000) return "0xreorgedhash5000";
          return `0xhash${blockNum}`;
        },
        async getLogs() {
          return [
            {
              transactionHash: bepTxHash,
              index: 0,
              blockNumber: 5002,
              blockHash: "0xhash5002",
              address: usdtBepContract,
              topics: encodedBep.topics,
              data: encodedBep.data,
            },
          ];
        },
        async getTransactionReceipt(hash: string) {
          if (hash.toLowerCase() !== bepTxHash.toLowerCase()) return null;
          return {
            status: 1,
            blockNumber: 5002,
            blockHash: "0xhash5002",
            logs: [
              {
                index: 0,
                address: usdtBepContract,
                topics: encodedBep.topics,
                data: encodedBep.data,
              },
            ],
          };
        },
      };

      const scan1 = await syncNetworkBlockListener("BEP20", { bep20: mockBep20 });
      expect(scan1.reorgDetected).toBe(true);
      expect(scan1.detectedCount).toBe(1);

      const midReq = await withSystemContext(async (client) => {
        const r = await client.query<{ status: string; confirmations: number; tx_hash: string }>(
          `SELECT status, confirmations, tx_hash FROM public.crypto_deposit_requests WHERE id = $1`,
          [bepInvoice.requestId]
        );
        return r.rows[0]!;
      });
      expect(midReq.status).toBe("Confirming");
      expect(midReq.confirmations).toBe(4);
      expect(midReq.tx_hash).toBe(bepTxHash);

      // Advance BSC head past 15 confirmations -> automatic finality -> Credited
      bscHead = 5020; // 5020 - 5002 + 1 = 19 confirmations
      await syncNetworkBlockListener("BEP20", {
        bep20: {
          ...mockBep20,
          async getBlockHash(blockNum: number) {
            return `0xhash${blockNum}`;
          },
          async getLogs() {
            return [];
          },
        },
      });

      const creditedReq = await withSystemContext(async (client) => {
        const r = await client.query<{ status: string; confirmations: number; received_amount: string }>(
          `SELECT status, confirmations, received_amount::text FROM public.crypto_deposit_requests WHERE id = $1`,
          [bepInvoice.requestId]
        );
        return r.rows[0]!;
      });
      expect(creditedReq.status).toBe("Credited");
      expect(creditedReq.confirmations).toBe(19);
      expect(d(creditedReq.received_amount).toNumber()).toBe(250);

      // 3. Test TRC20 Adapter Event Scanning (6-decimal USDT) -> Credited
      const trcInvoice = await createGatewayDepositRequest(user.userId, {
        network: "TRC20",
        expectedAmount: "150.25",
      });
      expect(trcInvoice.paymentReference).toMatch(/^SV-PAY-TRC20-/);
      expect(isValidTrc20Address(trcInvoice.depositAddress)).toBe(true);

      const trcTxHash = crypto.randomBytes(32).toString("hex");
      const toHex = decodeBase58Check(trcInvoice.depositAddress)!.subarray(1).toString("hex");
      const contractPayloadHex = decodeBase58Check(usdtTrcContract)!.toString("hex");
      const mockTrc20 = {
        async getNowBlockNumber() {
          return 70030; // 70030 - 70005 + 1 = 26 confirmations >= 19
        },
        async getBlockHeader(blockNum: number) {
          if (blockNum === 70000) return { blockId: "tronhash70000", timestampMs: Date.now() - 60000 };
          return { blockId: `tronhash${blockNum}`, timestampMs: Date.now() };
        },
        async getContractTransferEvents() {
          return [
            {
              transaction_id: trcTxHash,
              block_number: 70005,
              block_timestamp: Date.now(),
              event_index: 0,
              contract_address: usdtTrcContract,
              result: {
                from: "T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb",
                to: trcInvoice.depositAddress,
                value: "150250000", // 150.25 USDT (6 decimals)
              },
            },
          ];
        },
        async getTransactionInfo(hash: string) {
          if (hash !== trcTxHash) return null;
          return {
            id: trcTxHash,
            blockNumber: 70005,
            blockTimeStamp: Date.now(),
            receipt: { result: "SUCCESS" },
            log: [
              {
                address: contractPayloadHex,
                topics: [
                  "ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
                  "0000000000000000000000001111111111111111111111111111111111111111",
                  `000000000000000000000000${toHex}`,
                ],
                data: BigInt("150250000").toString(16).padStart(64, "0"),
              },
            ],
          };
        },
      };

      const trcScan = await syncNetworkBlockListener("TRC20", { trc20: mockTrc20 });
      expect(trcScan.detectedCount).toBe(1);

      const trcCredited = await withSystemContext(async (client) => {
        const w = await client.query<{ available_balance: string }>(
          `SELECT available_balance::text FROM public.wallet_accounts WHERE user_id = $1`,
          [user.userId]
        );
        const r = await client.query<{ status: string }>(
          `SELECT status FROM public.crypto_deposit_requests WHERE id = $1`,
          [trcInvoice.requestId]
        );
        return { balance: w.rows[0]!.available_balance, status: r.rows[0]!.status };
      });
      expect(trcCredited.status).toBe("Credited");
      expect(d(trcCredited.balance).toNumber()).toBe(400.25); // 250 + 150.25

      // 4. Compliance eligibility gate: newly restricted jurisdiction MUST NOT auto-credit!
      const blockedUser = await registerUser(
        {
          fullName: "Post-Onboarding Restricted User",
          email: `blk-${crypto.randomUUID()}@example.com`,
          phoneNumber: "+12025550199",
          country: "US",
          password: "BlockedPassword123!",
          confirmPassword: "BlockedPassword123!",
          referralCode: "",
        },
        { ipAddress: "127.0.0.1", userAgent: "vitest", allowRootRegistration: true }
      );
      await verifyEmailToken(blockedUser.devVerificationToken!);
      await withSystemContext((client) =>
        client.query(
          `UPDATE public.user_profiles SET jurisdiction_status = 'restricted' WHERE user_id = $1`,
          [blockedUser.userId]
        )
      );

      const blockedInv = await createGatewayDepositRequest(blockedUser.userId, {
        network: "BEP20",
        expectedAmount: "100.00",
      });
      const blockedHash = "0x" + crypto.randomBytes(32).toString("hex");
      const encBlocked = iface.encodeEventLog("Transfer", [
        "0x2222222222222222222222222222222222222222",
        blockedInv.depositAddress,
        BigInt("100000000000000000000"),
      ]);
      const heldRes = await verifyAndProgressGatewayDeposit(
        { depositId: blockedInv.requestId, txHash: blockedHash },
        {
          bep20: {
            ...mockBep20,
            async getBlockNumber() {
              return 5030;
            },
            async getTransactionReceipt() {
              return {
                status: 1,
                blockNumber: 5002,
                logs: [{ index: 0, address: usdtBepContract, topics: encBlocked.topics, data: encBlocked.data }],
              };
            },
          },
        }
      );
      expect(heldRes.status).toBe("Under Review");

      // Admin can resolve or fail review cleanly
      const failRes = await adminResolveGatewayDepositReview({
        requestId: blockedInv.requestId,
        adminUserId: user.userId,
        decision: "mark_failed",
        notes: "Rejected due to jurisdictional compliance restriction.",
      });
      expect(failRes.status).toBe("Failed");

      // 5. Invoice expiration + payment_audit_logs immutability + custody pool import + full ledger parity
      const expInv = await createGatewayDepositRequest(user.userId, {
        network: "BEP20",
        expectedAmount: "50.00",
      });
      await withSystemContext(async (client) => {
        await client.query(
          `UPDATE public.crypto_deposit_requests SET expires_at = NOW() - INTERVAL '1 hour' WHERE id = $1`,
          [expInv.requestId]
        );
        const expiredCount = await expireStaleDepositRequests(client);
        expect(expiredCount).toBeGreaterThanOrEqual(1);
        const stRes = await client.query<{ status: string }>(
          `SELECT status FROM public.crypto_deposit_requests WHERE id = $1`,
          [expInv.requestId]
        );
        expect(stRes.rows[0]!.status).toBe("Expired");
      });

      const poolImport = await importCustodyPoolAddresses({
        adminUserId: user.userId,
        networkCode: "BEP20",
        addresses: [HDNodeWallet.createRandom().address],
      });
      expect(poolImport.added).toBe(1);

      await expect(
        withSystemContext(async (client) => {
          await client.query(`UPDATE public.payment_audit_logs SET event_type = 'tampered'`);
        })
      ).rejects.toThrow(/immutable/i);

      await withSystemContext(async (client) => {
        const recon = await runLedgerReconciliation(client, user.userId);
        expect(recon.ledgerInvariantMatched).toBe(true);
        expect(recon.walletParityMatched).toBe(true);
      });
    } finally {
      // Restore original network configs cleanly
      for (const orig of origNets) {
        await withSystemContext(async (client) => {
          await client.query(
            `UPDATE public.crypto_networks
             SET is_testnet = $1, chain_id = $2, required_confirmations = $3,
                 treasury_address = $4, hd_xpub = $5
             WHERE code = $6`,
            [
              orig.is_testnet,
              orig.chain_id,
              orig.required_confirmations,
              orig.treasury_address,
              orig.hd_xpub,
              orig.code,
            ]
          );
        });
      }
    }
  });

  it("supports Super Admin manual ROI/Referral/Available fund add & remove and editable unique member_id with ledger parity", async () => {
    const tester = await registerUser(
      {
        fullName: "Two Wallet User",
        email: `tw-${crypto.randomUUID()}@example.com`,
        phoneNumber: "+12025550155",
        country: "US",
        password: "WalletPassword123!",
        confirmPassword: "WalletPassword123!",
        referralCode: "",
      },
      { ipAddress: "127.0.0.1", userAgent: "vitest", allowRootRegistration: true }
    );
    await verifyEmailToken(tester.devVerificationToken!);

    const customMemberId = `CUSTOM-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

    await withSystemContext(async (client) => {
      // Edit member_id cleanly
      await client.query(`UPDATE public.users SET member_id = $1 WHERE id = $2`, [
        customMemberId,
        tester.userId,
      ]);

      // Add & remove funds manually on ROI & Referral wallets
      await adminAdjustUserWallet(client, {
        referenceId: `TEST_ROI_ADD:${crypto.randomUUID()}`,
        userId: tester.userId,
        adminUserId: tester.userId,
        walletType: "roi",
        operation: "add",
        amount: "75.50",
        reason: "Unit test ROI credit",
      });

      await adminAdjustUserWallet(client, {
        referenceId: `TEST_REF_ADD:${crypto.randomUUID()}`,
        userId: tester.userId,
        adminUserId: tester.userId,
        walletType: "referral",
        operation: "add",
        amount: "30.00",
        reason: "Unit test Referral credit",
      });

      await adminAdjustUserWallet(client, {
        referenceId: `TEST_ROI_REM:${crypto.randomUUID()}`,
        userId: tester.userId,
        adminUserId: tester.userId,
        walletType: "roi",
        operation: "remove",
        amount: "15.50",
        reason: "Unit test ROI debit",
      });

      const w = await client.query<{
        roi_balance: string;
        referral_balance: string;
      }>(`SELECT roi_balance::text, referral_balance::text FROM public.wallet_accounts WHERE user_id = $1`, [
        tester.userId,
      ]);

      expect(d(w.rows[0]!.roi_balance).toNumber()).toBe(60);
      expect(d(w.rows[0]!.referral_balance).toNumber()).toBe(30);

      const uRow = await client.query<{ member_id: string }>(
        `SELECT member_id FROM public.users WHERE id = $1`,
        [tester.userId]
      );
      expect(uRow.rows[0]!.member_id).toBe(customMemberId);

      const recon = await runLedgerReconciliation(client, tester.userId);
      expect(recon.ledgerInvariantMatched).toBe(true);
      expect(recon.walletParityMatched).toBe(true);
    });
  });

  it("excludes Saturday and Sunday from investment interest distribution schedules (Mon-Fri only)", () => {
    // Start on Friday 2026-11-20T12:00:00Z -> next 10 daily periods must skip Sat/Sun!
    const fridayStart = new Date("2026-11-20T12:00:00Z");
    const dailyDates = generateBusinessDayScheduleDates(fridayStart, "daily", 10);
    expect(dailyDates).toHaveLength(10);
    for (const dt of dailyDates) {
      expect(isWeekendUtc(dt)).toBe(false);
    }
    // First payout after Friday must be Monday 2026-11-23
    expect(dailyDates[0]!.toISOString().slice(0, 10)).toBe("2026-11-23");

    // Weekly schedule landing on Saturday shifts forward to Monday
    const satWeekly = generateBusinessDayScheduleDates(new Date("2026-11-14T12:00:00Z"), "weekly", 14);
    for (const dt of satWeekly) {
      expect(isWeekendUtc(dt)).toBe(false);
    }
  });

  it("auto-credits daily ROI into user ROI wallet at 12:00 AM IST (Mon-Fri), skips weekends, is idempotent, and preserves ledger parity", async () => {
    const admin = await registerUser(
      {
        fullName: "ROI Cron Admin",
        email: `roia-${crypto.randomUUID()}@example.com`,
        phoneNumber: "+12025550166",
        country: "US",
        password: "RoiAdminPassword123!",
        confirmPassword: "RoiAdminPassword123!",
        referralCode: "",
      },
      { ipAddress: "127.0.0.1", userAgent: "vitest", allowRootRegistration: true }
    );

    const investor = await registerUser(
      {
        fullName: "ROI Daily Earner",
        email: `roiu-${crypto.randomUUID()}@example.com`,
        phoneNumber: "+12025550167",
        country: "IN",
        password: "RoiUserPassword123!",
        confirmPassword: "RoiUserPassword123!",
        referralCode: admin.referralCode,
      },
      { ipAddress: "127.0.0.1", userAgent: "vitest" }
    );

    const prod = await createDraftInvestmentProduct(admin.userId, {
      code: `R7-MIDNIGHT-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
      name: "Midnight 7% Daily Plan",
      description: "Automated 12:00 AM IST Mon-Fri daily ROI plan for integration testing.",
      minimumInvestment: "10",
      maximumInvestment: "10000",
      durationDays: 5,
      distributionFrequency: "daily",
      proposedRatePercent: "7",
      approvedReturnMethodology: "Daily Mon-Fri trading ROI",
      riskClassification: "moderate",
      principalRepaymentPolicy: "at_maturity",
      eligibleJurisdictions: ["ALL_ALLOWED"],
      excludedJurisdictions: ["KP"],
      disclosureDocumentTitle: "Midnight ROI Risk Disclosure",
      disclosureDocumentText: "Returns accrue Mon-Fri at 12:00 AM IST into your ROI wallet.",
    });

    await recordProductGovernanceApproval({
      productId: prod.productId,
      adminUserId: admin.userId,
      approvalType: "legal",
      approvalRef: "LEG-ROI-01",
    });
    await recordProductGovernanceApproval({
      productId: prod.productId,
      adminUserId: admin.userId,
      approvalType: "financial_and_funding",
      approvalRef: "FIN-ROI-01",
      fundingSourcePolicy: "Crypto & Commodities Trading Desk",
    });
    await recordProductGovernanceApproval({
      productId: prod.productId,
      adminUserId: admin.userId,
      approvalType: "activate",
    });

    await withSystemContext(async (client) => {
      await adminAdjustUserWallet(client, {
        referenceId: `TEST_ROI_FUND:${investor.userId}`,
        userId: investor.userId,
        adminUserId: admin.userId,
        walletType: "available",
        operation: "add",
        amount: "100",
        reason: "Seed 100 USDT for midnight ROI test",
      });
    });

    const app = await submitInvestmentApplication(investor.userId, {
      productId: prod.productId,
      amount: "100",
      disclosureAccepted: true,
    });

    // Pin schedule dates deterministically: Day 1 = Fri 2026-11-20, Day 2 = Mon 2026-11-23, Days 3..5 later
    const fixedDates = ["2026-11-20", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26"];
    await withSystemContext(async (client) => {
      for (let i = 0; i < fixedDates.length; i++) {
        await client.query(
          `UPDATE public.investment_schedules
           SET scheduled_date = $1::timestamptz
           WHERE position_id = $2 AND period_number = $3`,
          [`${fixedDates[i]}T00:00:00Z`, app.positionId, i + 1]
        );
      }
    });

    // 1. Before 12:00 AM IST on Friday (Thu 2026-11-19 23:59 IST = 18:29 UTC) -> 0 payouts
    const beforeMidnight = await settleDueDailyRoiDistributions({
      userId: investor.userId,
      asOfDate: new Date("2026-11-19T18:29:00Z"),
    });
    expect(beforeMidnight.settledCount).toBe(0);

    // 2. Exactly at 12:00 AM IST on Friday (2026-11-19T18:30:00Z) -> credits 7.00 USDT!
    const friMidnight = await settleDueDailyRoiDistributions({
      userId: investor.userId,
      asOfDate: new Date("2026-11-19T18:30:00Z"),
    });
    expect(friMidnight.settledCount).toBe(1);
    expect(friMidnight.totalCreditedUsdt).toBe("7.00");

    // 3. Re-running on Friday must be 100% idempotent (0 duplicate credits)
    const friRepeat = await settleDueDailyRoiDistributions({
      userId: investor.userId,
      asOfDate: new Date("2026-11-20T06:00:00Z"),
    });
    expect(friRepeat.settledCount).toBe(0);

    // 4. Saturday & Sunday -> 0 weekend profit
    const satRun = await settleDueDailyRoiDistributions({
      userId: investor.userId,
      asOfDate: new Date("2026-11-21T06:00:00Z"),
    });
    const sunRun = await settleDueDailyRoiDistributions({
      userId: investor.userId,
      asOfDate: new Date("2026-11-22T06:00:00Z"),
    });
    expect(satRun.settledCount).toBe(0);
    expect(sunRun.settledCount).toBe(0);

    // 5. Monday 12:00 AM IST (2026-11-22T18:30:00Z) -> credits Day 2 (7.00 USDT, total 14.00 USDT)
    const monMidnight = await settleDueDailyRoiDistributions({
      userId: investor.userId,
      asOfDate: new Date("2026-11-22T18:30:00Z"),
    });
    expect(monMidnight.settledCount).toBe(1);
    expect(monMidnight.totalCreditedUsdt).toBe("7.00");

    // Verify wallet ROI balance, position paid total, and global double-entry ledger parity
    await withSystemContext(async (client) => {
      const w = await client.query<{ roi_balance: string; approved_distributions_total: string }>(
        `SELECT roi_balance::text, approved_distributions_total::text FROM public.wallets WHERE user_id = $1`,
        [investor.userId]
      );
      expect(d(w.rows[0]!.roi_balance).toNumber()).toBe(14);
      expect(d(w.rows[0]!.approved_distributions_total).toNumber()).toBe(14);

      const pos = await client.query<{ total_distributions_paid: string }>(
        `SELECT total_distributions_paid::text FROM public.investment_positions WHERE id = $1`,
        [app.positionId]
      );
      expect(d(pos.rows[0]!.total_distributions_paid).toNumber()).toBe(14);

      const recon = await runLedgerReconciliation(client, admin.userId);
      expect(recon.ledgerInvariantMatched).toBe(true);
      expect(recon.walletParityMatched).toBe(true);
    });

    // Clean up test product
    await recordProductGovernanceApproval({
      productId: prod.productId,
      adminUserId: admin.userId,
      approvalType: "pause",
      reason: "Test cleanup",
    });
  });
});
