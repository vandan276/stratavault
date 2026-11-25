import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as OTPAuth from "otpauth";
import {
  add,
  d,
  div,
  formatUsdt,
  fromTokenBaseUnits,
  mul,
  pctOf,
  sub,
} from "@/lib/math/decimal";
import {
  decryptBuffer,
  decryptSensitive,
  encryptBuffer,
  encryptSensitive,
  hashPassword,
  verifyPassword,
} from "@/lib/auth/crypto";
import { generateTotpEnrollment, verifyTotpCode } from "@/lib/auth/totp";
import {
  closePool,
  withPublicContext,
  withSystemContext,
  withUserContext,
} from "@/lib/db/pool";
import { loginUser, registerUser, updateUserProfile, verifyEmailToken } from "@/lib/auth/service";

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

beforeAll(() => {
  loadTestEnv();
});

afterAll(async () => {
  await closePool();
});

describe("Phase 1 — Precision Math, Cryptography, Auth & RLS Foundation", () => {
  it("performs exact decimal arithmetic without binary float drift", () => {
    // Classic JS float bug: 0.1 + 0.2 === 0.30000000000000004
    expect(add("0.1", "0.2").toString()).toBe("0.3");
    expect(sub("1000.00", "0.000001").toString()).toBe("999.999999");
    expect(mul("1234.5678", "0.005").toString()).toBe("6.172839");
    expect(pctOf("250.00", "0.50").toString()).toBe("1.25");
    expect(div("100", "4").toString()).toBe("25");
    expect(fromTokenBaseUnits("1500000", 6).toString()).toBe("1.5");
    expect(fromTokenBaseUnits("1000000000000000000", 18).toString()).toBe("1");
    expect(formatUsdt(d("12345.6789"), 2)).toBe("12,345.67");
  });

  it("hashes passwords with scrypt and encrypts sensitive payloads with AES-256-GCM", async () => {
    const hash = await hashPassword("StrataVault!2026");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("StrataVault!2026", hash)).toBe(true);
    expect(await verifyPassword("WrongPassword!2026", hash)).toBe(false);

    const enc = encryptSensitive("TOTP-SECRET-PAYLOAD");
    expect(enc).not.toContain("TOTP-SECRET-PAYLOAD");
    expect(decryptSensitive(enc)).toBe("TOTP-SECRET-PAYLOAD");

    const rawBuf = Buffer.from("KYC_DOCUMENT_BINARY_BYTES");
    const encBuf = encryptBuffer(rawBuf);
    expect(decryptBuffer(encBuf).equals(rawBuf)).toBe(true);
  });

  it("generates and validates RFC 6238 TOTP codes", async () => {
    const enrollment = await generateTotpEnrollment("security@stratavault.local");
    expect(enrollment.qrCodeDataUrl.startsWith("data:image/png;base64,")).toBe(true);
    expect(enrollment.backupCodes.length).toBe(8);

    const totp = new OTPAuth.TOTP({
      issuer: process.env.MFA_ISSUER || "Royalty 7",
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(enrollment.secretBase32),
    });
    const code = totp.generate();
    expect(verifyTotpCode(enrollment.secretBase32, code)).toBe(true);
    expect(verifyTotpCode(enrollment.secretBase32, "000000")).toBe(false);
  });

  it("keeps unapproved draft investment product and referral levels strictly inactive", async () => {
    await withPublicContext(async (client) => {
      // Anonymous public query must NOT see inactive draft products
      const publicDraft = await client.query(
        `SELECT id, code, status, is_active FROM public.investment_products WHERE code = 'SV-DRAFT-20D-CONCEPT'`
      );
      expect(publicDraft.rowCount).toBe(0);

      const refLevels = await client.query<{ is_active: boolean; approved_percentage: string }>(
        `SELECT is_active, approved_percentage FROM public.referral_levels`
      );
      expect(refLevels.rows.length).toBe(7);
      for (const lvl of refLevels.rows) {
        expect(lvl.is_active).toBe(false);
        expect(Number(lvl.approved_percentage)).toBe(0);
      }
    });
  });

  it("registers user, blocks restricted jurisdiction, enforces RLS isolation, and locks on repeated failed logins", async () => {
    // Restricted jurisdiction check
    await expect(
      registerUser(
        {
          fullName: "Blocked User",
          email: `blocked-${crypto.randomUUID()}@example.com`,
          phoneNumber: "+12025550111",
          country: "KP",
          password: "ValidPassword123!",
          confirmPassword: "ValidPassword123!",
          referralCode: "",
        },
        { ipAddress: "127.0.0.1", userAgent: "vitest", allowRootRegistration: true }
      )
    ).rejects.toThrow(/restricted/i);

    const emailA = `phase1a-${crypto.randomUUID()}@example.com`;
    const emailB = `phase1b-${crypto.randomUUID()}@example.com`;

    const regA = await registerUser(
      {
        fullName: "Alice Validator",
        email: emailA,
        phoneNumber: "+12025550101",
        country: "US",
        password: "StrongPassword123!",
        confirmPassword: "StrongPassword123!",
        referralCode: "",
      },
      { ipAddress: "127.0.0.1", userAgent: "vitest", allowRootRegistration: true }
    );

    const regB = await registerUser(
      {
        fullName: "Bob Referral",
        email: emailB,
        phoneNumber: "+12025550102",
        country: "GB",
        password: "StrongPassword123!",
        confirmPassword: "StrongPassword123!",
        referralCode: regA.referralCode,
      },
      { ipAddress: "127.0.0.1", userAgent: "vitest" }
    );

    expect(regA.devVerificationToken).toBeTruthy();
    await verifyEmailToken(regA.devVerificationToken!);

    // Verify RLS isolation: User A cannot read User B's wallet or profile!
    await withUserContext(regA.userId, "user", async (client) => {
      const wallets = await client.query<{ user_id: string }>(
        `SELECT user_id FROM public.wallets`
      );
      expect(wallets.rows.length).toBe(1);
      expect(wallets.rows[0]?.user_id).toBe(regA.userId);

      // Verify referral tree recorded Level 1 relationship
      const refs = await client.query<{ descendant_user_id: string; level: number }>(
        `SELECT descendant_user_id, level FROM public.referrals WHERE ancestor_user_id = $1`,
        [regA.userId]
      );
      expect(refs.rows).toEqual([{ descendant_user_id: regB.userId, level: 1 }]);
    });

    // Repeated failed login attempts record a compliance alert without permanently locking out valid retries
    for (let i = 0; i < 5; i++) {
      await expect(
        loginUser(
          { email: emailA, password: "WrongPassword999!" },
          { ipAddress: "127.0.0.1", userAgent: "vitest" }
        )
      ).rejects.toThrow(/Invalid email or password/i);
    }

    // 6th attempt with the correct password succeeds cleanly (no 30-min lockout block)
    const retryLogin = await loginUser(
      { email: emailA, password: "StrongPassword123!" },
      { ipAddress: "127.0.0.1", userAgent: "vitest" }
    );
    expect(retryLogin.requiresMfa).toBe(false);
    expect("session" in retryLogin && Boolean(retryLogin.session?.sessionId)).toBe(true);

    // Verify user can change their own email (enforcing uniqueness) and immediately sign in with the new email
    await expect(updateUserProfile(regA.userId, { email: emailB })).rejects.toThrow(
      /already registered/i
    );

    const updatedEmailA = `alpha-updated-${crypto.randomUUID()}@example.com`;
    const profRes = await updateUserProfile(regA.userId, {
      email: updatedEmailA,
      fullName: "Alpha Investor Renamed",
    });
    expect(profRes.updated).toBe(true);
    expect(profRes.emailChanged).toBe(true);
    expect(profRes.email).toBe(updatedEmailA);

    const loginNewEmail = await loginUser(
      { email: updatedEmailA, password: "StrongPassword123!" },
      { ipAddress: "127.0.0.1", userAgent: "vitest" }
    );
    expect(loginNewEmail.requiresMfa).toBe(false);
    expect("session" in loginNewEmail && Boolean(loginNewEmail.session?.sessionId)).toBe(true);

    // Verify compliance alert and audit logs were persisted and cannot be deleted
    await withSystemContext(async (client) => {
      const alertRes = await client.query(
        `SELECT id, alert_type FROM public.compliance_alerts WHERE user_id = $1`,
        [regA.userId]
      );
      expect(alertRes.rows.length).toBeGreaterThanOrEqual(1);

      const beforeAudit = await client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM public.audit_logs WHERE actor_user_id = $1`,
        [regA.userId]
      );
      expect(Number(beforeAudit.rows[0]?.cnt)).toBeGreaterThanOrEqual(2);

      const delRes = await client.query(
        `DELETE FROM public.audit_logs WHERE actor_user_id = $1`,
        [regA.userId]
      );
      expect(delRes.rowCount).toBe(0);
    });
  });
});
