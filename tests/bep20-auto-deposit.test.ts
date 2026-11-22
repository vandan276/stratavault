import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ethers } from "ethers";
import { resetEnvCacheForTesting } from "@/lib/env";
import { closePool, withSystemContext } from "@/lib/db/pool";
import { registerUser } from "@/lib/auth/service";
import { runLedgerReconciliation } from "@/lib/ledger/engine";
import { deriveBep20SessionAddress } from "@/lib/bep20-gateway/hd-wallet";
import {
  generateBep20DepositSession,
  getAdminBep20DepositSuite,
  getUserDepositSession,
  listUserBep20DepositHistory,
} from "@/lib/bep20-gateway/sessions";
import { creditConfirmedBep20Session } from "@/lib/bep20-gateway/listener";

const TEST_MNEMONIC =
  "test test test test test test test test test test test junk";
const TEST_MASTER_WALLET = "0x4eE1c189bA2BAb1E61fC7274Eec00aE5231B66eB";

function loadTestEnv() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, "utf8");
    for (const line of content.split(/\r?\n/)) {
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

describe("BEP-20 Self-Hosted Auto-Deposit & Auto-Sweep Engine", () => {
  const originalMnemonic = process.env.HD_WALLET_MNEMONIC;
  const originalMaster = process.env.MASTER_SWEEP_WALLET_ADDRESS;
  const createdUserIds: string[] = [];

  beforeAll(() => {
    loadTestEnv();
    process.env.HD_WALLET_MNEMONIC = TEST_MNEMONIC;
    process.env.MASTER_SWEEP_WALLET_ADDRESS = TEST_MASTER_WALLET;
    resetEnvCacheForTesting();
  });

  afterAll(async () => {
    if (originalMnemonic === undefined) delete process.env.HD_WALLET_MNEMONIC;
    else process.env.HD_WALLET_MNEMONIC = originalMnemonic;

    if (originalMaster === undefined) delete process.env.MASTER_SWEEP_WALLET_ADDRESS;
    else process.env.MASTER_SWEEP_WALLET_ADDRESS = originalMaster;

    resetEnvCacheForTesting();
    await closePool();
  });

  it("derives unique deterministic BIP-44 m/44'/60'/0'/0/{index} BEP-20 addresses", () => {
    const a0 = deriveBep20SessionAddress(0);
    const a1 = deriveBep20SessionAddress(1);
    const expected0 = ethers.HDNodeWallet.fromPhrase(
      TEST_MNEMONIC,
      undefined,
      "m/44'/60'/0'/0/0"
    ).address;

    expect(a0.derivationPath).toBe("m/44'/60'/0'/0/0");
    expect(a0.depositAddress).toBe(expected0);
    expect(a1.derivationPath).toBe("m/44'/60'/0'/0/1");
    expect(a0.depositAddress).not.toBe(a1.depositAddress);
    expect(a0.canAutoSweep).toBe(true);
  });

  it("generates a 10-minute session, expires unpaid overdue sessions, atomically credits confirmed deposits with ledger parity, queues sweep, and populates user & admin reports", async () => {
    const email = `bep20.auto.${crypto.randomBytes(4).toString("hex")}@example.com`;
    const reg = await registerUser(
      {
        fullName: "BEP20 Test Investor",
        email,
        phoneNumber: "+15550199999",
        country: "US",
        password: "StrongPassword123!",
        confirmPassword: "StrongPassword123!",
      },
      { allowRootRegistration: true }
    );
    createdUserIds.push(reg.userId);

    // 1. Generate first session -> verify 10-minute expiry & QR code
    const session1 = await generateBep20DepositSession(reg.userId, "250.00");
    expect(session1.status).toBe("AWAITING_PAYMENT");
    expect(session1.derivationPath).toMatch(/^m\/44'\/60'\/0'\/0\/\d+$/);
    expect(session1.qrDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(session1.remainingSeconds).toBeGreaterThan(550);
    expect(session1.remainingSeconds).toBeLessThanOrEqual(600);

    // 2. Force session1 past expiry and verify automatic EXPIRED state transition
    await withSystemContext(async (client) => {
      await client.query(
        `UPDATE public.deposit_sessions SET expires_at = NOW() - INTERVAL '1 minute' WHERE id = $1`,
        [session1.id]
      );
    });
    const expiredView = await getUserDepositSession(reg.userId, session1.id);
    expect(expiredView.status).toBe("EXPIRED");
    expect(expiredView.remainingSeconds).toBe(0);

    // 3. Generate fresh second session -> distinct HD address
    const session2 = await generateBep20DepositSession(reg.userId, "150.00");
    expect(session2.depositAddress).not.toBe(session1.depositAddress);
    expect(session2.addressIndex).toBeGreaterThan(session1.addressIndex);

    // 4. Atomically credit confirmed 150.50 USDT deposit (>= 15 confirmations)
    const txHash = `0x${crypto.randomBytes(32).toString("hex")}`;
    const credit1 = await creditConfirmedBep20Session({
      sessionId: session2.id,
      txHash,
      fromAddress: "0x1111111111111111111111111111111111111111",
      amountUsdt: "150.5",
      blockNumber: 45_000_123,
      confirmations: 16,
    });
    expect(credit1.credited).toBe(true);
    expect(credit1.alreadyPaid).toBe(false);
    expect(Number(credit1.balanceAfter)).toBeCloseTo(150.5, 6);

    // Idempotency guard: second credit call must NOT double-credit!
    const creditDup = await creditConfirmedBep20Session({
      sessionId: session2.id,
      txHash,
      fromAddress: "0x1111111111111111111111111111111111111111",
      amountUsdt: "150.5",
      blockNumber: 45_000_123,
      confirmations: 17,
    });
    expect(creditDup.credited).toBe(false);
    expect(creditDup.alreadyPaid).toBe(true);

    // 5. Verify wallet_ledger + wallets + double-entry ledger reconciliation parity
    const check = await withSystemContext(async (client) => {
      const walletRes = await client.query<{ available_balance: string }>(
        `SELECT available_balance::text FROM public.wallets WHERE user_id = $1 AND currency = 'USDT'`,
        [reg.userId]
      );
      const wlRes = await client.query<{ type: string; status: string; amount: string; balance_after: string }>(
        `SELECT type, status, amount::text, balance_after::text FROM public.wallet_ledger WHERE user_id = $1`,
        [reg.userId]
      );
      const recon = await runLedgerReconciliation(client);
      return {
        walletBalance: walletRes.rows[0]?.available_balance,
        walletLedger: wlRes.rows[0],
        ledgerInvariantMatched: recon.ledgerInvariantMatched,
        walletParityMatched: recon.walletParityMatched,
      };
    });
    expect(Number(check.walletBalance)).toBeCloseTo(150.5, 6);
    expect(check.walletLedger?.type).toBe("USDT_BEP20_DEPOSIT");
    expect(check.walletLedger?.status).toBe("COMPLETED");
    expect(Number(check.walletLedger?.amount)).toBeCloseTo(150.5, 6);
    expect(check.ledgerInvariantMatched).toBe(true);
    expect(check.walletParityMatched).toBe(true);

    // 6. Verify User Deposit History & Admin Monitoring Suite
    const userHist = await listUserBep20DepositHistory(reg.userId);
    expect(userHist.length).toBe(2);
    expect(userHist[0]!.status).toBe("PAID");
    expect(userHist[1]!.status).toBe("EXPIRED");

    const adminSuite = await getAdminBep20DepositSuite({ search: email });
    expect(adminSuite.rows.length).toBe(2);
    const paidRow = adminSuite.rows.find((r) => r.sessionId === session2.id);
    expect(paidRow?.sweep?.status).toBe("PENDING");
    expect(paidRow?.sweep?.masterWallet).toBe(TEST_MASTER_WALLET);
    expect(Number(adminSuite.summary.totalDepositedTodayUsdt)).toBeGreaterThanOrEqual(150.5);
    expect(adminSuite.summary.pendingSweepsCount).toBeGreaterThanOrEqual(1);
    expect(adminSuite.summary.totalUniqueAddressesGenerated).toBeGreaterThanOrEqual(2);
  });
});
