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
