import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvCacheForTesting } from "@/lib/env";
import {
  buildDepositCreditedEmail,
  buildNotificationHtmlEmail,
  buildWelcomeCredentialsEmail,
  sendWelcomeCredentialsEmail,
} from "@/lib/notifications/email";

describe("Welcome Credentials Email (Resend API)", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      DATABASE_URL: originalEnv.DATABASE_URL || "postgresql://localhost:5432/test",
      SESSION_SECRET:
        originalEnv.SESSION_SECRET || "a".repeat(64),
      ENCRYPTION_MASTER_KEY:
        originalEnv.ENCRYPTION_MASTER_KEY || "b".repeat(64),
      RESEND_API_KEY: "",
      EMAIL_FROM: "",
      SMTP_HOST: "",
      SMTP_USER: "",
      SMTP_PASS: "",
    };
    resetEnvCacheForTesting();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
    resetEnvCacheForTesting();
    vi.restoreAllMocks();
  });

  it("builds HTML and plain-text welcome email with escaped Login ID, Password, and Referral Code", () => {
    const email = buildWelcomeCredentialsEmail({
      to: "alice@example.com",
      fullName: "Alice <VIP> & Co",
      email: "alice@example.com",
      password: "My<Pass>&\"123\"",
      referralCode: "SV1234ABCD",
      referralUrl: "https://royalty7.online/register?ref=SV1234ABCD",
      loginUrl: "https://royalty7.online/login",
    });

    expect(email.subject).toContain("Royalty 7");
    expect(email.text).toContain("Login ID (Email): alice@example.com");
    expect(email.text).toContain('Password: My<Pass>&"123"');
    expect(email.text).toContain("SV1234ABCD");
    expect(email.text).toContain("https://royalty7.online/login");

    // HTML escapes special characters safely without breaking password readability
    expect(email.html).toContain("Alice &lt;VIP&gt; &amp; Co");
    expect(email.html).toContain("My&lt;Pass&gt;&amp;&quot;123&quot;");
    expect(email.html).not.toContain("<Pass>");
    expect(email.html).toContain("alice@example.com");
    expect(email.html).toContain("SV1234ABCD");
  });

  it("returns 'skipped' cleanly when neither Resend nor SMTP is configured", async () => {
    const status = await sendWelcomeCredentialsEmail({
      to: "alice@example.com",
      fullName: "Alice",
      email: "alice@example.com",
      password: "StrongPassword123",
      referralCode: "SV1234ABCD",
      referralUrl: "https://royalty7.online/register?ref=SV1234ABCD",
      loginUrl: "https://royalty7.online/login",
    });

    expect(status).toBe("skipped");
  });

  it("sends via Resend API when RESEND_API_KEY is configured", async () => {
    process.env.RESEND_API_KEY = "re_test_123456";
    process.env.EMAIL_FROM = "Royalty 7 <noreply@royalty7.online>";
    resetEnvCacheForTesting();

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "email_123" }), { status: 200 })
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const status = await sendWelcomeCredentialsEmail({
      to: "alice@example.com",
      fullName: "Alice",
      email: "alice@example.com",
      password: "StrongPassword123",
      referralCode: "SV1234ABCD",
      referralUrl: "https://royalty7.online/register?ref=SV1234ABCD",
      loginUrl: "https://royalty7.online/login",
    });

    expect(status).toBe("sent");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_test_123456");
    const body = JSON.parse(init.body as string);
    expect(body.from).toBe("Royalty 7 <noreply@royalty7.online>");
    expect(body.to).toEqual(["alice@example.com"]);
    expect(body.text).toContain("StrongPassword123");
    expect(body.html).toContain("StrongPassword123");
  });

  it("returns 'failed' without throwing when Resend returns an error", async () => {
    process.env.RESEND_API_KEY = "re_bad_key";
    resetEnvCacheForTesting();

    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: "Unauthorized" }), { status: 401 })
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const status = await sendWelcomeCredentialsEmail({
      to: "alice@example.com",
      fullName: "Alice",
      email: "alice@example.com",
      password: "StrongPassword123",
      referralCode: "SV1234ABCD",
      referralUrl: "https://royalty7.online/register?ref=SV1234ABCD",
      loginUrl: "https://royalty7.online/login",
    });

    expect(status).toBe("failed");
  });

  it("builds a rich corporate HTML deposit receipt email with amount, new balance, and BscScan link", () => {
    const txHash = "0x" + "a".repeat(64);
    const deposit = buildDepositCreditedEmail({
      fullName: "Vandan <VIP>",
      title: "USDT BEP-20 Deposit Credited",
      message: "100.00 USDT (BEP-20) has been confirmed on BNB Smart Chain and credited to your Main E-Wallet.",
      amountUsdt: "100.00",
      network: "BEP20",
      depositAddress: "0x8894E0a0c962CB723c1976a4421c95949bE2D4E3",
      txHash,
      blockNumber: 45123456,
      confirmations: 15,
      balanceAfter: "250.00",
      appUrl: "https://royalty7.online",
    });

    expect(deposit.subject).toContain("+100.00 USDT");
    expect(deposit.html).toContain("+100.00");
    expect(deposit.html).toContain("250.00 USDT");
    expect(deposit.html).toContain("Vandan &lt;VIP&gt;");
    expect(deposit.html).toContain(`https://bscscan.com/tx/${txHash}`);
    expect(deposit.html).toContain("https://royalty7.online/dashboard/investments");
    expect(deposit.html).toContain("#b8f22c");

    const genericHtml = buildNotificationHtmlEmail({
      fullName: "Vandan",
      category: "distribution",
      title: "Daily ROI Credited",
      message: "7.00 USDT credited to your ROI Wallet.",
      appUrl: "https://royalty7.online",
    });
    expect(genericHtml).toContain("Daily ROI Credited");
    expect(genericHtml).toContain("https://royalty7.online/dashboard/investments");
  });
});
