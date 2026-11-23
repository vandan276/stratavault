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
  password: string;
  referralCode: string;
  referralUrl: string;
  loginUrl: string;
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
  const subject = "Welcome to Royalty 7 — Your Login Credentials";
  const safeName = escapeHtml(input.fullName || "Member");
  const safeEmail = escapeHtml(input.email);
  const safePassword = escapeHtml(input.password);
  const safeReferralCode = escapeHtml(input.referralCode);
  const safeReferralUrl = escapeHtml(input.referralUrl);
  const safeLoginUrl = escapeHtml(input.loginUrl);

  const text = [
    `Hello ${input.fullName || "Member"},`,
    "",
    "Welcome to Royalty 7! Your account is active and ready to use immediately.",
    "",
    "Your Login Credentials:",
    `Login ID (Email): ${input.email}`,
    `Password: ${input.password}`,
    `Your Referral Code: ${input.referralCode}`,
    `Your Referral Link: ${input.referralUrl}`,
    "",
    `Sign in now: ${input.loginUrl}`,
    "",
    "Security Reminder: Keep your login credentials private. We recommend saving them in a secure password manager and deleting this email afterward.",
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
  <body style="margin:0;padding:0;background-color:#050914;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f8fafc;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#050914;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#0b132b;border:1px solid #1e293b;border-top:3px solid #f5c518;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="padding:28px 32px 18px;text-align:center;border-bottom:1px solid #1e293b;">
                <div style="font-size:26px;font-weight:900;letter-spacing:0.08em;color:#ffffff;">
                  ROYALTY <span style="color:#f5c518;">7</span>
                </div>
                <div style="font-size:11px;font-weight:700;letter-spacing:0.24em;color:#94a3b8;margin-top:6px;">
                  INVEST &bull; EARN &bull; GROW
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 32px;">
                <h1 style="margin:0 0 10px;font-size:22px;font-weight:800;color:#ffffff;">
                  Welcome, ${safeName}!
                </h1>
                <p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:#cbd5e1;">
                  Your Royalty 7 account has been created and is <strong style="color:#34d399;">active immediately</strong>. Use the credentials below to sign in to your dashboard.
                </p>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#050914;border:1px solid #334155;border-radius:12px;margin-bottom:24px;">
                  <tr>
                    <td style="padding:18px 20px;">
                      <div style="font-size:11px;font-weight:800;letter-spacing:0.14em;color:#f5c518;text-transform:uppercase;margin-bottom:12px;">
                        Account Login Details
                      </div>
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:14px;line-height:1.8;">
                        <tr>
                          <td style="color:#94a3b8;padding:4px 0;width:140px;">Login ID (Email):</td>
                          <td style="color:#ffffff;font-weight:700;font-family:monospace;padding:4px 0;">${safeEmail}</td>
                        </tr>
                        <tr>
                          <td style="color:#94a3b8;padding:4px 0;">Password:</td>
                          <td style="color:#fde047;font-weight:700;font-family:monospace;padding:4px 0;">${safePassword}</td>
                        </tr>
                        <tr>
                          <td style="color:#94a3b8;padding:4px 0;">Referral Code:</td>
                          <td style="color:#34d399;font-weight:700;font-family:monospace;padding:4px 0;">${safeReferralCode}</td>
                        </tr>
                        <tr>
                          <td style="color:#94a3b8;padding:4px 0;vertical-align:top;">Referral Link:</td>
                          <td style="color:#93c5fd;word-break:break-all;padding:4px 0;">
                            <a href="${safeReferralUrl}" style="color:#93c5fd;text-decoration:none;">${safeReferralUrl}</a>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>

                <div style="text-align:center;margin-bottom:24px;">
                  <a href="${safeLoginUrl}" style="display:inline-block;padding:13px 32px;background:linear-gradient(90deg,#2563eb,#7c3aed);color:#ffffff;font-size:15px;font-weight:800;text-decoration:none;border-radius:999px;border:1px solid #f5c518;">
                    Sign In to Your Account &rarr;
                  </a>
                </div>

                <div style="padding:12px 16px;background-color:rgba(245,158,11,0.1);border:1px solid rgba(245,158,11,0.35);border-radius:10px;font-size:12px;line-height:1.5;color:#fde68a;">
                  <strong>Security Tip:</strong> Please store your password safely and delete this email once saved. Never share your password with anyone.
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:18px 32px;text-align:center;border-top:1px solid #1e293b;font-size:12px;color:#64748b;">
                &copy; ${new Date().getFullYear()} Royalty 7 &bull; <a href="${safeLoginUrl}" style="color:#f5c518;text-decoration:none;">royalty7.online</a>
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
  <body style="margin:0;padding:0;background-color:#080e05;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f2f8ea;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#080e05;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#0f180a;border:1px solid rgba(184,242,44,0.2);border-top:4px solid #b8f22c;border-radius:20px;overflow:hidden;">
            <tr>
              <td style="padding:26px 32px 18px;text-align:center;border-bottom:1px solid rgba(184,242,44,0.12);">
                <div style="font-size:24px;font-weight:800;letter-spacing:0.04em;color:#f2f8ea;">
                  Royalty<span style="color:#b8f22c;margin-left:4px;">7</span>
                </div>
                <div style="font-size:10px;font-weight:700;letter-spacing:0.22em;color:#7f9471;text-transform:uppercase;margin-top:6px;">
                  Treasury &amp; Withdrawal Security
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 32px;">
                <h1 style="margin:0 0 10px;font-size:20px;font-weight:700;color:#ffffff;">
                  Verify Your USDT Withdrawal
                </h1>
                <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#c4d4b7;">
                  Hello ${safeName}, enter the one-time 6-digit verification code below to authorize your automated BEP-20 USDT withdrawal.
                </p>

                <div style="background:linear-gradient(145deg,#d1fb5c 0%,#b8f22c 60%,#a2e01e 100%);border-radius:16px;padding:22px;text-align:center;margin-bottom:24px;">
                  <div style="font-size:11px;font-weight:700;letter-spacing:0.18em;color:#0d3116;text-transform:uppercase;margin-bottom:8px;">
                    One-Time Verification Code
                  </div>
                  <div style="font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:36px;font-weight:900;letter-spacing:0.28em;color:#091a07;">
                    ${safeOtp}
                  </div>
                  <div style="font-size:12px;font-weight:600;color:#0d3116;margin-top:8px;">
                    Valid for ${input.expiresMinutes} minutes &bull; Single use only
                  </div>
                </div>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#14210d;border:1px solid rgba(184,242,44,0.14);border-radius:14px;margin-bottom:22px;">
                  <tr>
                    <td style="padding:16px 20px;font-size:13px;line-height:1.8;">
                      <div style="font-size:11px;font-weight:700;letter-spacing:0.14em;color:#b8f22c;text-transform:uppercase;margin-bottom:8px;">
                        Withdrawal Details
                      </div>
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                        <tr>
                          <td style="color:#7f9471;padding:3px 0;width:130px;">Amount:</td>
                          <td style="color:#ffffff;font-weight:700;font-family:monospace;padding:3px 0;">${safeAmount} USDT (BEP-20)</td>
                        </tr>
                        <tr>
                          <td style="color:#7f9471;padding:3px 0;">Source Wallet:</td>
                          <td style="color:#e6f9b8;font-weight:600;padding:3px 0;">${safeWallet}</td>
                        </tr>
                        ${
                          safeLabel
                            ? `<tr><td style="color:#7f9471;padding:3px 0;">Beneficiary:</td><td style="color:#ffffff;font-weight:600;padding:3px 0;">${safeLabel}</td></tr>`
                            : ""
                        }
                        <tr>
                          <td style="color:#7f9471;padding:3px 0;vertical-align:top;">Destination:</td>
                          <td style="color:#b8f22c;font-family:monospace;word-break:break-all;padding:3px 0;">
                            <a href="${safeBscUrl}" style="color:#b8f22c;text-decoration:none;">${safeDest}</a>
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
              <td style="padding:16px 32px;text-align:center;border-top:1px solid rgba(184,242,44,0.1);font-size:11px;color:#7f9471;">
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
  <body style="margin:0;padding:24px;background-color:#080e05;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#f2f8ea;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#0f180a;border:1px solid rgba(184,242,44,0.2);border-top:4px solid #b8f22c;border-radius:18px;padding:28px;">
      <tr><td>
        <h2 style="margin:0 0 10px;color:#b8f22c;">Withdrawal Confirmed On-Chain</h2>
        <p style="color:#c4d4b7;font-size:14px;line-height:1.6;">
          Hello ${escapeHtml(input.fullName || "Client")}, your withdrawal of <strong style="color:#ffffff;">${escapeHtml(input.amountUsdt)} USDT (BEP-20)</strong> has been verified on BscScan and completed.
        </p>
        <p style="font-family:monospace;font-size:12px;color:#c4d4b7;word-break:break-all;background:#14210d;padding:12px;border-radius:10px;">
          Destination: ${escapeHtml(input.destinationAddress)}<br/>
          TX Hash: ${escapeHtml(input.txHash)}
        </p>
        <p style="margin-top:18px;">
          <a href="${escapeHtml(input.bscScanTxUrl)}" style="display:inline-block;padding:10px 20px;background:#b8f22c;color:#091a07;font-weight:700;text-decoration:none;border-radius:999px;font-size:13px;">
            View Transaction on BscScan &rarr;
          </a>
        </p>
      </td></tr>
    </table>
  </body>
</html>`;

  return sendTransactionalEmail({ to: input.to, subject, text, html });
}
