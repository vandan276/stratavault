import nodemailer from "nodemailer";
import { getEnv } from "@/lib/env";

export type EmailDeliveryStatus = "sent" | "skipped" | "failed";

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface WelcomeCredentialsEmailInput {
  to: string;
  fullName: string;
  email: string;
  referralCode: string;
  referralUrl: string;
  loginUrl: string;
}

export interface RegistrationOtpEmailInput {
  to: string;
  fullName: string;
  otpCode: string;
  expiresInMinutes: number;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function stripQuotes(value: string | undefined): string {
  return (value ?? "").trim().replace(/^["']|["']$/g, "").trim();
}

function resolveFromAddress(): string {
  const env = getEnv();
  const customFrom = stripQuotes(env.EMAIL_FROM);
  if (customFrom) return customFrom;
  const smtpFrom = stripQuotes(env.SMTP_FROM);
  if (smtpFrom && !smtpFrom.endsWith(".local")) return smtpFrom;
  return "Royalty 7 <noreply@royalty7.online>";
}

async function sendViaResend(input: SendEmailInput): Promise<EmailDeliveryStatus> {
  const env = getEnv();
  const apiKey = env.RESEND_API_KEY?.trim();
  if (!apiKey) return "skipped";

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: resolveFromAddress(),
        to: [input.to],
        subject: input.subject,
        text: input.text,
        ...(input.html ? { html: input.html } : {}),
      }),
      signal: AbortSignal.timeout(8_000),
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => "");
      console.error(
        `[email] Resend delivery failed (${response.status}):`,
        errBody.slice(0, 300)
      );
      return "failed";
    }

    return "sent";
  } catch (err) {
    console.error("[email] Resend network error:", err instanceof Error ? err.message : err);
    return "failed";
  }
}

async function sendViaSmtp(input: SendEmailInput): Promise<EmailDeliveryStatus> {
  const env = getEnv();
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) {
    return "skipped";
  }

  try {
    const transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });

    await transporter.sendMail({
      from: resolveFromAddress(),
      to: input.to,
      subject: input.subject,
      text: input.text,
      ...(input.html ? { html: input.html } : {}),
    });

    return "sent";
  } catch (err) {
    console.error("[email] SMTP delivery failed:", err instanceof Error ? err.message : err);
    return "failed";
  }
}

/**
 * Sends an outbound transactional email via Resend API (preferred on Vercel),
 * falling back to SMTP when configured. Never throws so business flows remain resilient.
 */
export async function sendTransactionalEmail(
  input: SendEmailInput
): Promise<EmailDeliveryStatus> {
  const env = getEnv();
  if (env.RESEND_API_KEY?.trim()) {
    return sendViaResend(input);
  }
  return sendViaSmtp(input);
}

export function buildWelcomeCredentialsEmail(input: WelcomeCredentialsEmailInput): {
  subject: string;
  text: string;
  html: string;
} {
  const subject = "Welcome to Royalty 7 — Your Account Is Ready";
  const safeName = escapeHtml(input.fullName || "Member");
  const safeEmail = escapeHtml(input.email);
  const safeReferralCode = escapeHtml(input.referralCode);
  const safeReferralUrl = escapeHtml(input.referralUrl);
  const safeLoginUrl = escapeHtml(input.loginUrl);

  const text = [
    `Hello ${input.fullName || "Member"},`,
    "",
    "Welcome to Royalty 7! Your account is active and ready to use immediately.",
    "",
    "Your Account Details:",
    `Login ID (Email): ${input.email}`,
    `Your Referral Code: ${input.referralCode}`,
    `Your Referral Link: ${input.referralUrl}`,
    "",
    `Sign in now: ${input.loginUrl}`,
    "",
    "Sign in with the password you chose when you registered. We never send passwords by email. If you forget yours, use Forgot Password on the sign-in page.",
    "",
    "— Royalty 7 Team",
    "Invest • Earn • Grow",
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#05070f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f4f6ff;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#05070f;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#0a0e1c;border:1px solid rgba(227,185,85,0.2);border-top:4px solid #e3b955;border-radius:22px;overflow:hidden;">
            <tr>
              <td style="padding:26px 32px 18px;text-align:center;border-bottom:1px solid rgba(227,185,85,0.12);">
                <div style="font-size:25px;font-weight:800;letter-spacing:0.03em;color:#f4f6ff;">
                  Royalty<span style="color:#e3b955;margin-left:4px;">7</span>
                </div>
                <div style="font-size:10px;font-weight:700;letter-spacing:0.24em;color:#6f7894;text-transform:uppercase;margin-top:6px;">
                  Capital &amp; Digital Assets &bull; Client Onboarding
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 32px;">
                <h1 style="margin:0 0 10px;font-size:22px;font-weight:800;color:#ffffff;">
                  Welcome, ${safeName}!
                </h1>
                <p style="margin:0 0 22px;font-size:14px;line-height:1.65;color:#aab2cc;">
                  Your Royalty 7 account has been provisioned and is <strong style="color:#e3b955;">active immediately</strong>. Sign in with your email and the password you chose when you registered.
                </p>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#111733;border:1px solid rgba(227,185,85,0.15);border-radius:16px;margin-bottom:24px;">
                  <tr>
                    <td style="padding:18px 20px;">
                      <div style="font-size:10px;font-weight:800;letter-spacing:0.16em;color:#e3b955;text-transform:uppercase;margin-bottom:12px;">
                        Account Login Details
                      </div>
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13px;line-height:1.85;">
                        <tr>
                          <td style="color:#6f7894;padding:4px 0;width:140px;">Login ID (Email):</td>
                          <td style="color:#ffffff;font-weight:700;font-family:monospace;padding:4px 0;">${safeEmail}</td>
                        </tr>
                        <tr>
                          <td style="color:#6f7894;padding:4px 0;">Referral Code:</td>
                          <td style="color:#e3b955;font-weight:700;font-family:monospace;padding:4px 0;">${safeReferralCode}</td>
                        </tr>
                        <tr>
                          <td style="color:#6f7894;padding:4px 0;vertical-align:top;">Referral Link:</td>
                          <td style="color:#e3b955;word-break:break-all;padding:4px 0;">
                            <a href="${safeReferralUrl}" style="color:#e3b955;text-decoration:none;">${safeReferralUrl}</a>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>

                <div style="text-align:center;margin-bottom:24px;">
                  <a href="${safeLoginUrl}" style="display:inline-block;padding:13px 32px;background-color:#e3b955;color:#1a1204;font-size:14px;font-weight:800;text-decoration:none;border-radius:999px;">
                    Sign In to Client Portal &rarr;
                  </a>
                </div>

                <div style="padding:12px 16px;background-color:rgba(227,185,85,0.07);border:1px solid rgba(227,185,85,0.2);border-radius:12px;font-size:12px;line-height:1.5;color:#aab2cc;">
                  <strong style="color:#fbf3dd;">Security Tip:</strong> We never send passwords by email. If you forget yours, use Forgot Password on the sign-in page. Never share your password or verification codes with anyone.
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:18px 32px;text-align:center;border-top:1px solid rgba(227,185,85,0.1);font-size:11px;color:#6f7894;">
                &copy; ${new Date().getFullYear()} Royalty 7 &bull; <a href="${safeLoginUrl}" style="color:#e3b955;text-decoration:none;">royalty7.online</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}

export async function sendWelcomeCredentialsEmail(
  input: WelcomeCredentialsEmailInput
): Promise<EmailDeliveryStatus> {
  const { subject, text, html } = buildWelcomeCredentialsEmail(input);
  return sendTransactionalEmail({
    to: input.to,
    subject,
    text,
    html,
  });
}

export interface WithdrawalOtpEmailInput {
  to: string;
  fullName: string;
  otpCode: string;
  amountUsdt: string;
  sourceWalletLabel: string;
  destinationAddress: string;
  beneficiaryLabel?: string | null;
  bscScanUrl: string;
  expiresMinutes: number;
}

export function buildWithdrawalOtpEmail(input: WithdrawalOtpEmailInput): {
  subject: string;
  text: string;
  html: string;
} {
  const subject = `Royalty 7 — Withdrawal Verification Code: ${input.otpCode}`;
  const safeName = escapeHtml(input.fullName || "Client");
  const safeOtp = escapeHtml(input.otpCode);
  const safeAmount = escapeHtml(input.amountUsdt);
  const safeWallet = escapeHtml(input.sourceWalletLabel);
  const safeDest = escapeHtml(input.destinationAddress);
  const safeLabel = input.beneficiaryLabel ? escapeHtml(input.beneficiaryLabel) : null;
  const safeBscUrl = escapeHtml(input.bscScanUrl);

  const text = [
    `Hello ${input.fullName || "Client"},`,
    "",
    `Your one-time verification code (OTP) to authorize your USDT (BEP-20) withdrawal is:`,
    "",
    `    ${input.otpCode}`,
    "",
    `This code expires in ${input.expiresMinutes} minutes and can only be used once.`,
    "",
    "Withdrawal Summary:",
    `- Amount: ${input.amountUsdt} USDT (BEP-20 / BNB Smart Chain)`,
    `- Source Wallet: ${input.sourceWalletLabel}`,
    `- Beneficiary: ${input.beneficiaryLabel ? `${input.beneficiaryLabel} — ` : ""}${input.destinationAddress}`,
    `- BscScan Verification: ${input.bscScanUrl}`,
    "",
    "If you did NOT initiate this withdrawal, do NOT share this code and change your account password immediately.",
    "",
    "— Royalty 7 Treasury Security",
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#05070f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f4f6ff;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#05070f;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#0a0e1c;border:1px solid rgba(227,185,85,0.2);border-top:4px solid #e3b955;border-radius:20px;overflow:hidden;">
            <tr>
              <td style="padding:26px 32px 18px;text-align:center;border-bottom:1px solid rgba(227,185,85,0.12);">
                <div style="font-size:24px;font-weight:800;letter-spacing:0.04em;color:#f4f6ff;">
                  Royalty<span style="color:#e3b955;margin-left:4px;">7</span>
                </div>
                <div style="font-size:10px;font-weight:700;letter-spacing:0.22em;color:#6f7894;text-transform:uppercase;margin-top:6px;">
                  Treasury &amp; Withdrawal Security
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 32px;">
                <h1 style="margin:0 0 10px;font-size:20px;font-weight:700;color:#ffffff;">
                  Verify Your USDT Withdrawal
                </h1>
                <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#aab2cc;">
                  Hello ${safeName}, enter the one-time 6-digit verification code below to authorize your automated BEP-20 USDT withdrawal.
                </p>

                <div style="background:linear-gradient(145deg,#f7e2a8 0%,#e3b955 60%,#c8962f 100%);border-radius:16px;padding:22px;text-align:center;margin-bottom:24px;">
                  <div style="font-size:11px;font-weight:700;letter-spacing:0.18em;color:#1a1204;text-transform:uppercase;margin-bottom:8px;">
                    One-Time Verification Code
                  </div>
                  <div style="font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:36px;font-weight:900;letter-spacing:0.28em;color:#1a1204;">
                    ${safeOtp}
                  </div>
                  <div style="font-size:12px;font-weight:600;color:#1a1204;margin-top:8px;">
                    Valid for ${input.expiresMinutes} minutes &bull; Single use only
                  </div>
                </div>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#111733;border:1px solid rgba(227,185,85,0.14);border-radius:14px;margin-bottom:22px;">
                  <tr>
                    <td style="padding:16px 20px;font-size:13px;line-height:1.8;">
                      <div style="font-size:11px;font-weight:700;letter-spacing:0.14em;color:#e3b955;text-transform:uppercase;margin-bottom:8px;">
                        Withdrawal Details
                      </div>
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                        <tr>
                          <td style="color:#6f7894;padding:3px 0;width:130px;">Amount:</td>
                          <td style="color:#ffffff;font-weight:700;font-family:monospace;padding:3px 0;">${safeAmount} USDT (BEP-20)</td>
                        </tr>
                        <tr>
                          <td style="color:#6f7894;padding:3px 0;">Source Wallet:</td>
                          <td style="color:#fbf3dd;font-weight:600;padding:3px 0;">${safeWallet}</td>
                        </tr>
                        ${
                          safeLabel
                            ? `<tr><td style="color:#6f7894;padding:3px 0;">Beneficiary:</td><td style="color:#ffffff;font-weight:600;padding:3px 0;">${safeLabel}</td></tr>`
                            : ""
                        }
                        <tr>
                          <td style="color:#6f7894;padding:3px 0;vertical-align:top;">Destination:</td>
                          <td style="color:#e3b955;font-family:monospace;word-break:break-all;padding:3px 0;">
                            <a href="${safeBscUrl}" style="color:#e3b955;text-decoration:none;">${safeDest}</a>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>

                <div style="padding:12px 16px;background-color:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.3);border-radius:12px;font-size:12px;line-height:1.5;color:#fecaca;">
                  <strong>Security Notice:</strong> Never share this code with anyone. Royalty 7 support will never ask for your withdrawal OTP.
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 32px;text-align:center;border-top:1px solid rgba(227,185,85,0.1);font-size:11px;color:#6f7894;">
                &copy; ${new Date().getFullYear()} Royalty 7 &bull; BNB Smart Chain (BEP-20) Treasury
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}

export async function sendWithdrawalOtpEmail(
  input: WithdrawalOtpEmailInput
): Promise<EmailDeliveryStatus> {
  const { subject, text, html } = buildWithdrawalOtpEmail(input);
  return sendTransactionalEmail({
    to: input.to,
    subject,
    text,
    html,
  });
}

export async function sendWithdrawalCompletedEmail(input: {
  to: string;
  fullName: string;
  amountUsdt: string;
  destinationAddress: string;
  txHash: string;
  bscScanTxUrl: string;
}): Promise<EmailDeliveryStatus> {
  const subject = `Royalty 7 — ${input.amountUsdt} USDT Withdrawal Confirmed on BscScan`;
  const text = [
    `Hello ${input.fullName || "Client"},`,
    "",
    `Your USDT (BEP-20) withdrawal of ${input.amountUsdt} USDT has been confirmed on BNB Smart Chain.`,
    "",
    `Destination Wallet: ${input.destinationAddress}`,
    `Transaction Hash: ${input.txHash}`,
    `View on BscScan: ${input.bscScanTxUrl}`,
    "",
    "— Royalty 7 Treasury",
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#05070f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f4f6ff;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#05070f;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#0a0e1c;border:1px solid rgba(227,185,85,0.2);border-top:4px solid #e3b955;border-radius:20px;overflow:hidden;">
            <tr>
              <td style="padding:26px 32px 18px;text-align:center;border-bottom:1px solid rgba(227,185,85,0.12);">
                <div style="font-size:24px;font-weight:800;letter-spacing:0.04em;color:#f4f6ff;">
                  Royalty<span style="color:#e3b955;margin-left:4px;">7</span>
                </div>
                <div style="font-size:10px;font-weight:700;letter-spacing:0.22em;color:#6f7894;text-transform:uppercase;margin-top:6px;">
                  Treasury Settlement &bull; BEP-20
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 32px;">
                <div style="background:linear-gradient(145deg,#f7e2a8 0%,#e3b955 60%,#c8962f 100%);border-radius:16px;padding:22px;text-align:center;margin-bottom:24px;">
                  <div style="font-size:11px;font-weight:700;letter-spacing:0.16em;color:#1a1204;text-transform:uppercase;margin-bottom:6px;">
                    &#10003; Withdrawal Confirmed On-Chain
                  </div>
                  <div style="font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:32px;font-weight:900;color:#1a1204;">
                    ${escapeHtml(input.amountUsdt)} USDT
                  </div>
                  <div style="font-size:12px;font-weight:600;color:#1a1204;margin-top:6px;">
                    Delivered via BNB Smart Chain (BEP-20)
                  </div>
                </div>
                <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#aab2cc;">
                  Hello ${escapeHtml(input.fullName || "Client")}, your withdrawal has been verified on BscScan and settled to your beneficiary wallet.
                </p>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#111733;border:1px solid rgba(227,185,85,0.14);border-radius:14px;margin-bottom:22px;">
                  <tr>
                    <td style="padding:16px 20px;font-size:13px;line-height:1.8;">
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                        <tr>
                          <td style="color:#6f7894;padding:4px 0;width:125px;vertical-align:top;">Destination:</td>
                          <td style="color:#f4f6ff;font-family:monospace;word-break:break-all;padding:4px 0;">${escapeHtml(input.destinationAddress)}</td>
                        </tr>
                        <tr>
                          <td style="color:#6f7894;padding:4px 0;vertical-align:top;">TX Hash:</td>
                          <td style="color:#e3b955;font-family:monospace;word-break:break-all;padding:4px 0;">
                            <a href="${escapeHtml(input.bscScanTxUrl)}" style="color:#e3b955;text-decoration:none;">${escapeHtml(input.txHash)}</a>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
                <div style="text-align:center;">
                  <a href="${escapeHtml(input.bscScanTxUrl)}" style="display:inline-block;padding:12px 26px;background-color:#e3b955;color:#1a1204;font-weight:800;text-decoration:none;border-radius:999px;font-size:13px;">
                    View Transaction on BscScan &rarr;
                  </a>
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 32px;text-align:center;border-top:1px solid rgba(227,185,85,0.1);font-size:11px;color:#6f7894;">
                &copy; ${new Date().getFullYear()} Royalty 7 &bull; Capital &amp; Digital Assets
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return sendTransactionalEmail({ to: input.to, subject, text, html });
}

export interface DepositReceiptEmailInput {
  fullName?: string | null;
  title: string;
  message: string;
  amountUsdt?: string | null;
  network?: string | null;
  depositAddress?: string | null;
  txHash?: string | null;
  blockNumber?: number | string | null;
  confirmations?: number | string | null;
  balanceAfter?: string | null;
  referenceId?: string | null;
  isPendingDetection?: boolean;
  appUrl?: string;
}

/**
 * Builds a sleek, corporate Paynx-inspired HTML & text email for USDT BEP-20 deposit receipts.
 */
export function buildDepositCreditedEmail(input: DepositReceiptEmailInput): {
  subject: string;
  text: string;
  html: string;
} {
  const baseUrl = (input.appUrl || getEnv().NEXT_PUBLIC_APP_URL || "https://royalty7.online").replace(
    /\/+$/,
    ""
  );
  const safeName = escapeHtml(input.fullName?.trim() || "Valued Client");
  const amountNum = input.amountUsdt ? Number(input.amountUsdt) : NaN;
  const formattedAmount = Number.isFinite(amountNum)
    ? amountNum.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : input.amountUsdt || null;
  const balNum = input.balanceAfter ? Number(input.balanceAfter) : NaN;
  const formattedBalance = Number.isFinite(balNum)
    ? balNum.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : null;

  const networkLabel =
    (input.network || "BEP20").toUpperCase() === "BEP20"
      ? "BNB Smart Chain (BEP-20)"
      : String(input.network);
  const txHash = input.txHash?.trim() || null;
  const isRealTxHash = Boolean(txHash && /^0x[0-9a-fA-F]{64}$/.test(txHash));
  const bscScanTxUrl = isRealTxHash
    ? `https://bscscan.com/tx/${encodeURIComponent(txHash!)}`
    : null;
  const investUrl = `${baseUrl}/dashboard/investments`;
  const walletUrl = `${baseUrl}/dashboard/wallet`;

  const subject = formattedAmount
    ? input.isPendingDetection
      ? `Royalty 7 — ${formattedAmount} USDT Deposit Detected on BEP-20`
      : `Royalty 7 — +${formattedAmount} USDT Deposit Confirmed & Credited`
    : input.title;

  const badgeLabel = input.isPendingDetection
    ? "DEPOSIT DETECTED &bull; CONFIRMING ON BSC"
    : "&#10003; CONFIRMED &amp; CREDITED TO MAIN E-WALLET";

  const statusText = input.isPendingDetection
    ? "Awaiting Block Confirmations"
    : input.confirmations
      ? `Confirmed (${escapeHtml(String(input.confirmations))} BSC blocks)`
      : "Confirmed & Credited";

  const rows: Array<{ label: string; valueHtml: string }> = [
    {
      label: "Status",
      valueHtml: `<span style="display:inline-block;padding:2px 10px;border-radius:999px;background-color:${
        input.isPendingDetection ? "rgba(245,158,11,0.18)" : "rgba(227,185,85,0.18)"
      };color:${
        input.isPendingDetection ? "#fcd34d" : "#f7e2a8"
      };font-size:11px;font-weight:700;">${statusText}</span>`,
    },
    {
      label: "Asset &amp; Network",
      valueHtml: `<strong style="color:#f4f6ff;">USDT &bull; ${escapeHtml(networkLabel)}</strong>`,
    },
  ];

  if (formattedBalance) {
    rows.push({
      label: "New Main Balance",
      valueHtml: `<strong style="color:#e3b955;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:14px;">${escapeHtml(formattedBalance)} USDT</strong>`,
    });
  }
  if (input.depositAddress) {
    rows.push({
      label: "Deposit Address",
      valueHtml: `<span style="color:#f4f6ff;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:12px;word-break:break-all;">${escapeHtml(input.depositAddress)}</span>`,
    });
  }
  if (txHash) {
    rows.push({
      label: "Transaction Hash",
      valueHtml: bscScanTxUrl
        ? `<a href="${escapeHtml(bscScanTxUrl)}" style="color:#e3b955;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:12px;word-break:break-all;text-decoration:none;">${escapeHtml(txHash)}</a>`
        : `<span style="color:#aab2cc;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:12px;word-break:break-all;">${escapeHtml(txHash)}</span>`,
    });
  }
  if (input.blockNumber) {
    rows.push({
      label: "BSC Block",
      valueHtml: `<span style="color:#f4f6ff;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:12px;">#${escapeHtml(String(input.blockNumber))}</span>`,
    });
  }
  rows.push({
    label: "Timestamp (UTC)",
    valueHtml: `<span style="color:#aab2cc;font-size:12px;">${escapeHtml(
      new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC"
    )}</span>`,
  });

  const receiptRowsHtml = rows
    .map(
      (r, idx) => `
      <tr>
        <td style="color:#6f7894;padding:9px 0;width:140px;vertical-align:top;font-size:12px;font-weight:600;${
          idx > 0 ? "border-top:1px solid rgba(227,185,85,0.08);" : ""
        }">${r.label}</td>
        <td style="padding:9px 0;vertical-align:top;font-size:13px;text-align:right;${
          idx > 0 ? "border-top:1px solid rgba(227,185,85,0.08);" : ""
        }">${r.valueHtml}</td>
      </tr>`
    )
    .join("");

  const textLines = [
    `Hello ${input.fullName?.trim() || "Valued Client"},`,
    "",
    input.message,
    "",
    "Deposit Receipt:",
    ...(formattedAmount ? [`- Amount: +${formattedAmount} USDT`] : []),
    `- Network: ${networkLabel}`,
    ...(formattedBalance ? [`- New Main Wallet Balance: ${formattedBalance} USDT`] : []),
    ...(input.depositAddress ? [`- Deposit Address: ${input.depositAddress}`] : []),
    ...(txHash ? [`- Transaction Hash: ${txHash}`] : []),
    ...(bscScanTxUrl ? [`- View on BscScan: ${bscScanTxUrl}`] : []),
    "",
    `Activate an Investment Plan: ${investUrl}`,
    `View Your Wallet: ${walletUrl}`,
    "",
    "— Royalty 7 Treasury",
  ];

  const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#05070f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f4f6ff;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#05070f;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#0a0e1c;border:1px solid rgba(227,185,85,0.2);border-top:4px solid #e3b955;border-radius:22px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,0.55);">
            <!-- Top Brand Header -->
            <tr>
              <td style="padding:26px 32px 18px;text-align:center;border-bottom:1px solid rgba(227,185,85,0.12);">
                <div style="font-size:25px;font-weight:800;letter-spacing:0.03em;color:#f4f6ff;">
                  Royalty<span style="color:#e3b955;margin-left:4px;">7</span>
                </div>
                <div style="font-size:10px;font-weight:700;letter-spacing:0.24em;color:#6f7894;text-transform:uppercase;margin-top:6px;">
                  Capital &amp; Digital Assets &bull; Treasury Receipt
                </div>
              </td>
            </tr>

            <!-- Main Body -->
            <tr>
              <td style="padding:28px 32px;">
                <!-- Signature Luminous Lime Amount Hero Card -->
                <div style="background:linear-gradient(145deg,#f7e2a8 0%,#e3b955 55%,#c8962f 100%);border-radius:18px;padding:24px 20px;text-align:center;margin-bottom:24px;">
                  <div style="display:inline-block;background-color:#0a1030;color:#f7e2a8;font-size:10px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;padding:5px 12px;border-radius:999px;margin-bottom:12px;">
                    ${badgeLabel}
                  </div>
                  ${
                    formattedAmount
                      ? `<div style="font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:38px;font-weight:900;letter-spacing:-0.02em;color:#1a1204;line-height:1.1;">
                          +${escapeHtml(formattedAmount)} <span style="font-size:18px;font-weight:800;opacity:0.78;">USDT</span>
                        </div>`
                      : `<div style="font-size:24px;font-weight:800;color:#1a1204;line-height:1.2;">
                          ${escapeHtml(input.title)}
                        </div>`
                  }
                  <div style="font-size:12px;font-weight:600;color:#1a1204;margin-top:8px;">
                    ${
                      input.isPendingDetection
                        ? "Blockchain confirmations are being tracked automatically"
                        : "Settled via BNB Smart Chain (BEP-20) &bull; Ready to deploy"
                    }
                  </div>
                </div>

                <!-- Greeting & Summary -->
                <p style="margin:0 0 8px;font-size:15px;font-weight:700;color:#ffffff;">
                  Hello ${safeName},
                </p>
                <p style="margin:0 0 22px;font-size:14px;line-height:1.65;color:#aab2cc;">
                  ${escapeHtml(input.message)}
                </p>

                <!-- Structured On-Chain Receipt Box -->
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#111733;border:1px solid rgba(227,185,85,0.14);border-radius:16px;margin-bottom:26px;">
                  <tr>
                    <td style="padding:18px 20px;">
                      <div style="font-size:10px;font-weight:800;letter-spacing:0.16em;color:#e3b955;text-transform:uppercase;margin-bottom:10px;">
                        On-Chain Deposit Receipt
                      </div>
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                        ${receiptRowsHtml}
                      </table>
                    </td>
                  </tr>
                </table>

                <!-- Action CTA Buttons -->
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:22px;">
                  <tr>
                    <td align="center">
                      <a href="${escapeHtml(investUrl)}" style="display:inline-block;padding:13px 28px;background-color:#e3b955;color:#1a1204;font-size:14px;font-weight:800;text-decoration:none;border-radius:999px;margin:4px;">
                        Activate Investment Plan &rarr;
                      </a>
                      ${
                        bscScanTxUrl
                          ? `<a href="${escapeHtml(bscScanTxUrl)}" style="display:inline-block;padding:12px 22px;background-color:#161e44;border:1px solid rgba(227,185,85,0.35);color:#f7e2a8;font-size:13px;font-weight:700;text-decoration:none;border-radius:999px;margin:4px;">
                              View on BscScan &#8599;
                            </a>`
                          : `<a href="${escapeHtml(walletUrl)}" style="display:inline-block;padding:12px 22px;background-color:#161e44;border:1px solid rgba(227,185,85,0.35);color:#f7e2a8;font-size:13px;font-weight:700;text-decoration:none;border-radius:999px;margin:4px;">
                              Open My Wallets &rarr;
                            </a>`
                      }
                    </td>
                  </tr>
                </table>

                <!-- Security Note -->
                <div style="padding:12px 16px;background-color:rgba(227,185,85,0.06);border:1px solid rgba(227,185,85,0.16);border-radius:12px;font-size:12px;line-height:1.55;color:#98a2c0;">
                  <strong style="color:#fbf3dd;">Next Step:</strong> Your Main E-Wallet balance is now live. Open your Client Portal to allocate into an active plan and begin receiving automated Mon&ndash;Fri 12:00 AM IST ROI distributions.
                </div>
              </td>
            </tr>

            <!-- Footer -->
            <tr>
              <td style="padding:18px 32px;text-align:center;border-top:1px solid rgba(227,185,85,0.1);font-size:11px;color:#6f7894;">
                &copy; ${new Date().getFullYear()} Royalty 7 &bull; <a href="${escapeHtml(baseUrl)}" style="color:#e3b955;text-decoration:none;">royalty7.online</a> &bull; Automated BEP-20 Treasury
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text: textLines.join("\n"), html };
}

/**
 * Corporate branded HTML email wrapper for all general notifications (ROI payouts, referrals, withdrawals, security alerts).
 */
export function buildNotificationHtmlEmail(input: {
  fullName?: string | null;
  category: string;
  title: string;
  message: string;
  metadata?: Record<string, unknown>;
  appUrl?: string;
}): string {
  const baseUrl = (input.appUrl || getEnv().NEXT_PUBLIC_APP_URL || "https://royalty7.online").replace(
    /\/+$/,
    ""
  );
  const safeName = escapeHtml(input.fullName?.trim() || "Valued Client");
  const safeTitle = escapeHtml(input.title);
  const safeMessage = escapeHtml(input.message);
  const safeCategory = escapeHtml(input.category.replace(/_/g, " ").toUpperCase());

  const txHashRaw =
    typeof input.metadata?.txHash === "string" ? input.metadata.txHash.trim() : null;
  const bscScanTxUrl =
    txHashRaw && /^0x[0-9a-fA-F]{64}$/.test(txHashRaw)
      ? `https://bscscan.com/tx/${encodeURIComponent(txHashRaw)}`
      : null;

  const ctaPath =
    input.category === "withdrawal"
      ? "/dashboard/withdraw"
      : input.category === "distribution" || input.category === "investment"
        ? "/dashboard/investments"
        : input.category === "referral"
          ? "/dashboard/referrals"
          : "/dashboard";
  const ctaUrl = `${baseUrl}${ctaPath}`;

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#05070f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f4f6ff;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#05070f;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#0a0e1c;border:1px solid rgba(227,185,85,0.2);border-top:4px solid #e3b955;border-radius:20px;overflow:hidden;">
            <tr>
              <td style="padding:24px 32px 16px;text-align:center;border-bottom:1px solid rgba(227,185,85,0.12);">
                <div style="font-size:24px;font-weight:800;letter-spacing:0.03em;color:#f4f6ff;">
                  Royalty<span style="color:#e3b955;margin-left:4px;">7</span>
                </div>
                <div style="font-size:10px;font-weight:700;letter-spacing:0.22em;color:#6f7894;text-transform:uppercase;margin-top:6px;">
                  Client Portal Alert &bull; ${safeCategory}
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 32px;">
                <div style="display:inline-block;padding:4px 12px;border-radius:999px;background-color:rgba(227,185,85,0.14);border:1px solid rgba(227,185,85,0.28);color:#f7e2a8;font-size:10px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;margin-bottom:14px;">
                  ${safeCategory}
                </div>
                <h1 style="margin:0 0 12px;font-size:21px;font-weight:800;color:#ffffff;line-height:1.25;">
                  ${safeTitle}
                </h1>
                <p style="margin:0 0 8px;font-size:14px;color:#f4f6ff;">
                  Hello ${safeName},
                </p>
                <p style="margin:0 0 22px;font-size:14px;line-height:1.65;color:#aab2cc;">
                  ${safeMessage}
                </p>
                ${
                  txHashRaw
                    ? `<div style="background-color:#111733;border:1px solid rgba(227,185,85,0.14);border-radius:12px;padding:12px 16px;margin-bottom:22px;font-size:12px;">
                        <div style="color:#6f7894;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;font-size:10px;margin-bottom:4px;">Transaction Reference</div>
                        <div style="font-family:monospace;color:#e3b955;word-break:break-all;">
                          ${
                            bscScanTxUrl
                              ? `<a href="${escapeHtml(bscScanTxUrl)}" style="color:#e3b955;text-decoration:none;">${escapeHtml(txHashRaw)}</a>`
                              : escapeHtml(txHashRaw)
                          }
                        </div>
                      </div>`
                    : ""
                }
                <div style="text-align:center;">
                  <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;padding:12px 26px;background-color:#e3b955;color:#1a1204;font-size:13px;font-weight:800;text-decoration:none;border-radius:999px;">
                    Open Client Portal &rarr;
                  </a>
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 32px;text-align:center;border-top:1px solid rgba(227,185,85,0.1);font-size:11px;color:#6f7894;">
                &copy; ${new Date().getFullYear()} Royalty 7 &bull; <a href="${escapeHtml(baseUrl)}" style="color:#e3b955;text-decoration:none;">royalty7.online</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function buildRegistrationOtpEmail(input: RegistrationOtpEmailInput): {
  subject: string;
  text: string;
  html: string;
} {
  const baseUrl = (getEnv().NEXT_PUBLIC_APP_URL || "https://royalty7.online").replace(/\/+$/, "");
  const safeName = escapeHtml(input.fullName?.trim() || "New Member");
  const safeOtp = escapeHtml(input.otpCode);
  const subject = `${input.otpCode} — Your Royalty 7 Registration Verification Code`;

  const text = [
    `Hello ${input.fullName?.trim() || "New Member"},`,
    "",
    "Use the 6-digit verification code below to complete your Royalty 7 account registration:",
    "",
    `Verification Code: ${input.otpCode}`,
    "",
    `This code expires in ${input.expiresInMinutes} minutes and can only be used once.`,
    "If you did not try to create an account on Royalty 7, you can safely ignore this email.",
    "",
    "— Royalty 7 Security Team",
    baseUrl,
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#05070f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f4f6ff;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#05070f;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background-color:#0a0e1c;border:1px solid rgba(227,185,85,0.22);border-top:4px solid #e3b955;border-radius:20px;overflow:hidden;">
            <tr>
              <td style="padding:26px 32px 18px;text-align:center;border-bottom:1px solid rgba(227,185,85,0.12);">
                <div style="font-size:24px;font-weight:800;letter-spacing:0.03em;color:#f4f6ff;">
                  Royalty<span style="color:#e3b955;margin-left:4px;">7</span>
                </div>
                <div style="font-size:10px;font-weight:700;letter-spacing:0.22em;color:#6f7894;text-transform:uppercase;margin-top:6px;">
                  Account Registration Verification
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:30px 32px;text-align:center;">
                <p style="margin:0 0 10px;font-size:15px;color:#f4f6ff;">
                  Hello <strong>${safeName}</strong>,
                </p>
                <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#aab2cc;">
                  Enter the 6-digit verification code below to confirm your email address and activate your Royalty 7 account.
                </p>
                <div style="display:inline-block;padding:18px 34px;border-radius:16px;background-color:#111733;border:1px solid rgba(227,185,85,0.45);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:36px;font-weight:900;letter-spacing:0.28em;color:#f7e2a8;">
                  ${safeOtp}
                </div>
                <p style="margin:22px 0 0;font-size:12px;color:#98a2c0;">
                  This code expires in <strong style="color:#f4f6ff;">${input.expiresInMinutes} minutes</strong> and can only be used once.
                </p>
                <div style="margin-top:22px;padding:12px 16px;background-color:rgba(227,185,85,0.06);border:1px solid rgba(227,185,85,0.16);border-radius:12px;font-size:12px;line-height:1.55;color:#98a2c0;text-align:left;">
                  <strong style="color:#fbf3dd;">Security Notice:</strong> Never share this verification code with anyone. If you did not request a new Royalty 7 account, please ignore this message.
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 32px;text-align:center;border-top:1px solid rgba(227,185,85,0.1);font-size:11px;color:#6f7894;">
                &copy; ${new Date().getFullYear()} Royalty 7 &bull; <a href="${escapeHtml(baseUrl)}" style="color:#e3b955;text-decoration:none;">royalty7.online</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}

export async function sendRegistrationOtpEmail(
  input: RegistrationOtpEmailInput
): Promise<EmailDeliveryStatus> {
  const { subject, text, html } = buildRegistrationOtpEmail(input);
  return sendTransactionalEmail({ to: input.to, subject, text, html });
}
