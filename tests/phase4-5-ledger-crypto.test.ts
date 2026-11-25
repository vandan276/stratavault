import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { AbiCoder, Interface } from "ethers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  closePool,
  withSystemContext,
} from "@/lib/db/pool";
import {
  adminAdjustUserWallet,
  deleteLedgerTransaction,
  getSystemLedgerAccountId,
  getUserLedgerAccountId,
  lockAndAdjustWallet,
  postLedgerTransaction,
  recordVerifiedFundingPoolInjection,
  reverseLedgerTransaction,
  runLedgerReconciliation,
} from "@/lib/ledger/engine";
import {
  decodeBase58Check,
  encodeBase58Check,
  isValidBep20Address,
  isValidTrc20Address,
  tronHexToBase58,
} from "@/lib/blockchain/address";
import { verifyBep20UsdtTransfer } from "@/lib/blockchain/bep20";
import { verifyTrc20UsdtTransfer } from "@/lib/blockchain/trc20";
import {
  adminResolveDepositReview,
  verifyAndProgressDeposit,
} from "@/lib/deposits/service";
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

describe("Phase 4 & 5 — Double-Entry Ledger, Blockchain Verification & Deposit State Machine", () => {
  it("validates BEP20 and TRC20 Base58Check addresses accurately", () => {
    expect(isValidBep20Address("0x55d398326f99059fF775485246999027B3197955")).toBe(true);
    expect(isValidBep20Address("0xINVALID")).toBe(false);

    // Official TRC20 USDT Contract address is a valid TRON Base58Check address
    expect(isValidTrc20Address("TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t")).toBe(true);
    expect(isValidTrc20Address("TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6X")).toBe(false);

    const decoded = decodeBase58Check("TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t");
    expect(decoded).not.toBeNull();
    expect(encodeBase58Check(decoded!)).toBe("TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t");
  });

  it("verifies BEP20 USDT logs via RPC adapter and rejects wrong contract or spoofed destination", async () => {
    const usdtContract = "0x55d398326f99059fF775485246999027B3197955";
    const treasury = "0x1111111111111111111111111111111111111111";
    const sender = "0x2222222222222222222222222222222222222222";
    const iface = new Interface([
      "event Transfer(address indexed from, address indexed to, uint256 value)",
    ]);
    const encoded = iface.encodeEventLog("Transfer", [
      sender,
      treasury,
      BigInt("250500000000000000000"), // 250.5 USDT (18 decimals)
    ]);

    const mockBep20Adapter = {
      async getTransactionReceipt() {
        return {
          status: 1,
          blockNumber: 1000,
          logs: [
            {
              address: usdtContract,
              topics: encoded.topics,
              data: encoded.data,
            },
          ],
        };
      },
      async getBlockNumber() {
        return 1020; // 21 confirmations
      },
      async getBlockTimestamp() {
        return new Date("2026-11-17T10:00:00Z");
      },
    };

    const ok = await verifyBep20UsdtTransfer(
      "0x" + "a".repeat(64),
      treasury,
      usdtContract,
      mockBep20Adapter
    );
    expect(ok.succeeded).toBe(true);
    expect(ok.confirmations).toBe(21);
    expect(ok.amount?.toString()).toBe("250.5");
    expect(ok.contractMatched).toBe(true);
    expect(ok.destinationMatched).toBe(true);

    // Spoofed wrong contract check
    const wrongContract = await verifyBep20UsdtTransfer(
      "0x" + "b".repeat(64),
      treasury,
      "0x9999999999999999999999999999999999999999",
      mockBep20Adapter
    );
    expect(wrongContract.succeeded).toBe(false);
    expect(wrongContract.contractMatched).toBe(false);
  });

  it("verifies TRC20 USDT event logs with 6-decimal precision", async () => {
    const trcContract = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
    const contractPayload = decodeBase58Check(trcContract)!;
    const toAddr = tronHexToBase58("3333333333333333333333333333333333333333");
    const coder = AbiCoder.defaultAbiCoder();
    const dataHex = coder.encode(["uint256"], [BigInt("150250000")]).replace(/^0x/, ""); // 150.25 USDT

    const mockTrc20Adapter = {
      async getTransactionInfo() {
        return {
          id: "c".repeat(64),
          blockNumber: 50000,
          blockTimeStamp: Date.now(),
          receipt: { result: "SUCCESS" },
          log: [
            {
              address: contractPayload.toString("hex"),
              topics: [
                "ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
                "0000000000000000000000004444444444444444444444444444444444444444",
                "0000000000000000000000003333333333333333333333333333333333333333",
              ],
              data: dataHex,
            },
          ],
        };
      },
      async getNowBlockNumber() {
        return 50025; // 26 confirmations
      },
    };

    const res = await verifyTrc20UsdtTransfer(
      "c".repeat(64),
      toAddr,
      trcContract,
      mockTrc20Adapter
    );
    expect(res.succeeded).toBe(true);
    expect(res.confirmations).toBe(26);
    expect(res.amount?.toString()).toBe("150.25");
  });

  it("enforces immutable double-entry ledger, rejects unbalanced transactions, supports reversals & full deposit lifecycle", async () => {
    const reg = await registerUser(
      {
        fullName: "Ledger Tester",
        email: `ledger-${crypto.randomUUID()}@example.com`,
        phoneNumber: "+12025550177",
        country: "US",
        password: "LedgerPassword123!",
        confirmPassword: "LedgerPassword123!",
        referralCode: "",
      },
      { ipAddress: "127.0.0.1", userAgent: "vitest", allowRootRegistration: true }
    );
    await verifyEmailToken(reg.devVerificationToken!);

    // 1. Unbalanced transaction must be rejected
    await expect(
      withSystemContext(async (client) => {
        const userAvail = await getUserLedgerAccountId(client, reg.userId, "user_available");
        const clearing = await getSystemLedgerAccountId(client, "platform_external_clearing");
        await postLedgerTransaction(client, {
          referenceId: `UNBAL:${crypto.randomUUID()}`,
          userId: reg.userId,
          transactionType: "adjustment",
          amount: "100",
          description: "Bad unbalanced test",
          legs: [
            { accountId: clearing, entryType: "DEBIT", amount: "100" },
            { accountId: userAvail, userId: reg.userId, entryType: "CREDIT", amount: "99" },
          ],
        });
      })
    ).rejects.toThrow(/Unbalanced ledger posting/i);

    // 2. Deposit progression: Confirming -> Credited + Duplicate & Underpayment checks
    const treasuryBep = "0x1111111111111111111111111111111111111111";
    const usdtBep = "0x55d398326f99059fF775485246999027B3197955";
    const depId = await withSystemContext(async (client) => {
      const r = await client.query<{ id: string }>(
        `INSERT INTO public.crypto_deposits (
          user_id, currency, network, expected_amount, deposit_address,
          token_contract_address, required_confirmations, status
        ) VALUES ($1, 'USDT', 'BEP20', 500, $2, $3, 15, 'Awaiting Payment')
        RETURNING id`,
        [reg.userId, treasuryBep, usdtBep]
      );
      return r.rows[0]!.id;
    });

    const iface = new Interface([
      "event Transfer(address indexed from, address indexed to, uint256 value)",
    ]);
    const txHash = "0x" + crypto.randomBytes(32).toString("hex");
    const encoded = iface.encodeEventLog("Transfer", [
      "0x2222222222222222222222222222222222222222",
      treasuryBep,
      BigInt("500000000000000000000"), // 500 USDT
    ]);

    let currentBlock = 1004; // 5 confirmations (< 15)
    const adapter = {
      bep20: {
        async getTransactionReceipt() {
          return {
            status: 1,
            blockNumber: 1000,
            logs: [{ address: usdtBep, topics: encoded.topics, data: encoded.data }],
          };
        },
        async getBlockNumber() {
          return currentBlock;
        },
        async getBlockTimestamp() {
          return new Date();
        },
      },
    };

    const step1 = await verifyAndProgressDeposit(
      { depositId: depId, txHash, enforceOwnerId: reg.userId },
      adapter
    );
    expect(step1.status).toBe("Confirming");
    expect(step1.confirmations).toBe(5);

    // Confirmations progress to 16 (>= 15)
    currentBlock = 1015;
    const step2 = await verifyAndProgressDeposit(
      { depositId: depId, txHash, enforceOwnerId: reg.userId },
      adapter
    );
    expect(step2.status).toBe("Credited");

    // Duplicate txHash on a second deposit must fail and flag Under Review
    const depId2 = await withSystemContext(async (client) => {
      const r = await client.query<{ id: string }>(
        `INSERT INTO public.crypto_deposits (
          user_id, currency, network, expected_amount, deposit_address,
          token_contract_address, required_confirmations, status
        ) VALUES ($1, 'USDT', 'BEP20', 500, $2, $3, 15, 'Awaiting Payment')
        RETURNING id`,
        [reg.userId, treasuryBep, usdtBep]
      );
      return r.rows[0]!.id;
    });
    await expect(
      verifyAndProgressDeposit({ depositId: depId2, txHash }, adapter)
    ).rejects.toThrow(/already been claimed/i);

    // Wrong-network tx hash detection (64 hex without 0x on BEP20)
    const trcLookingHash = crypto.randomBytes(32).toString("hex");
    const wrongNetRes = await verifyAndProgressDeposit(
      { depositId: depId2, txHash: trcLookingHash },
      adapter
    );
    expect(wrongNetRes.status).toBe("Under Review");

    // Underpayment detection & Admin resolution
    const depUnderId = await withSystemContext(async (client) => {
      const r = await client.query<{ id: string }>(
        `INSERT INTO public.crypto_deposits (
          user_id, currency, network, expected_amount, deposit_address,
          token_contract_address, required_confirmations, status
        ) VALUES ($1, 'USDT', 'BEP20', 500, $2, $3, 15, 'Awaiting Payment')
        RETURNING id`,
        [reg.userId, treasuryBep, usdtBep]
      );
      return r.rows[0]!.id;
    });
    const underEnc = iface.encodeEventLog("Transfer", [
      "0x2222222222222222222222222222222222222222",
      treasuryBep,
      BigInt("450000000000000000000"), // 450 USDT instead of 500
    ]);
    const underRes = await verifyAndProgressDeposit(
      { depositId: depUnderId, txHash: "0x" + crypto.randomBytes(32).toString("hex") },
      {
        bep20: {
          async getTransactionReceipt() {
            return {
              status: 1,
              blockNumber: 1000,
              logs: [{ address: usdtBep, topics: underEnc.topics, data: underEnc.data }],
            };
          },
          async getBlockNumber() {
            return 1020;
          },
          async getBlockTimestamp() {
            return new Date();
          },
        },
      }
    );
    expect(underRes.status).toBe("Under Review");

    await adminResolveDepositReview({
      depositId: depUnderId,
      adminUserId: reg.userId,
      decision: "credit_verified_amount",
      notes: "Credited verified 450 USDT after underpayment review",
    });

    // 3. Reversal & Ledger Reconciliation Check
    const injTxId = await withSystemContext(async (client) => {
      const walletRes = await client.query<{ available_balance: string }>(
        `SELECT available_balance::text FROM public.wallets WHERE user_id = $1`,
        [reg.userId]
      );
      expect(d(walletRes.rows[0]!.available_balance).toNumber()).toBe(950);

      // Test funding pool injection + reversal
      const inj = await recordVerifiedFundingPoolInjection(client, {
        referenceId: `TEST_POOL:${crypto.randomUUID()}`,
        poolCategory: "platform_yield_funding_pool",
        amount: "100",
        fundingSourceReference: "TEST-REVENUE-AUDIT",
        adminUserId: reg.userId,
      });

      await reverseLedgerTransaction(client, {
        originalTransactionId: inj.transactionId,
        adminUserId: reg.userId,
        reason: "Unit test reversal",
      });
      return inj.transactionId;
    });

    // Verify ledger_entries immutability trigger on direct SQL UPDATE and DELETE (in isolated txs)
    await expect(
      withSystemContext(async (client) => {
        await client.query(`UPDATE public.ledger_entries SET amount = 999999 WHERE transaction_id = $1`, [
          injTxId,
        ]);
      })
    ).rejects.toThrow(/strictly immutable|permission|policy/i);

    await expect(
      withSystemContext(async (client) => {
        await client.query(`DELETE FROM public.ledger_transactions WHERE id = $1`, [injTxId]);
      })
    ).rejects.toThrow(/cannot be deleted|permission|policy/i);

    // Super Admin authorized delete of a manual adjustment removes the ledger row, restores wallet balance,
    // and keeps global double-entry & wallet parity 100% matched!
    const adjTxId = await withSystemContext(async (client) => {
      const adj = await adminAdjustUserWallet(client, {
        referenceId: `ADMIN_ADJ:ROI:${crypto.randomBytes(6).toString("hex")}`,
        userId: reg.userId,
        adminUserId: reg.userId,
        walletType: "roi",
        operation: "add",
        amount: "30.00",
        reason: "Temporary test ROI adjustment",
      });
      return adj.transactionId;
    });

    await withSystemContext(async (client) => {
      const del = await deleteLedgerTransaction(client, {
        transactionId: adjTxId,
        adminUserId: reg.userId,
        reason: "Cleanup test adjustment",
      });
      expect(del.deleted).toBe(true);
      expect(del.entriesDeleted).toBe(2);
      expect(del.walletClamped).toBe(false);

      const exists = await client.query(`SELECT 1 FROM public.ledger_transactions WHERE id = $1`, [
        adjTxId,
      ]);
      expect(exists.rowCount).toBe(0);

      const wRes = await client.query<{ roi_balance: string }>(
        `SELECT roi_balance::text FROM public.wallets WHERE user_id = $1 AND currency = 'USDT'`,
        [reg.userId]
      );
      expect(Number(wRes.rows[0]?.roi_balance ?? "0")).toBe(0);
    });

    // Prevent negative wallet spend (in isolated tx)
    await expect(
      withSystemContext(async (client) => {
        await lockAndAdjustWallet(client, reg.userId, "USDT", { availableDelta: "-5000" });
      })
    ).rejects.toThrow(/Insufficient/i);

    await withSystemContext(async (client) => {
      const recon = await runLedgerReconciliation(client, reg.userId);
      expect(recon.ledgerInvariantMatched).toBe(true);
      expect(recon.walletParityMatched).toBe(true);
    });
  });
});
