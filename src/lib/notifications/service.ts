import type { PoolClient } from "pg";
import nodemailer from "nodemailer";
import { getEnv } from "@/lib/env";

export type NotificationCategory =
  | "auth"
  | "kyc"
  | "deposit"
  | "withdrawal"
  | "investment"
  | "distribution"
  | "referral"
  | "security"
  | "compliance";

export interface DispatchNotificationInput {
  userId: string;
  templateCode: string;
  category: NotificationCategory;
  variables?: Record<string, string>;
  metadata?: Record<string, unknown>;
  fallbackTitle: string;
  fallbackMessage: string;
  sendEmailIfConfigured?: boolean;
}

function renderTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => vars[key] ?? "");
}

async function sendSmtpEmail(to: string, subject: string, text: string): Promise<"sent" | "skipped" | "failed"> {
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
      from: env.SMTP_FROM,
      to,
      subject,
      text,
    });
    return "sent";
  } catch (err) {
    console.error("[notifications] SMTP delivery failed:", err);
    return "failed";
  }
}

export async function dispatchNotification(
  client: PoolClient,
  input: DispatchNotificationInput
): Promise<string> {
  const vars = input.variables ?? {};
  const tplRes = await client.query<{
    channel: string;
    subject_template: string;
    body_template: string;
    is_active: boolean;
  }>(
    `SELECT channel, subject_template, body_template, is_active
     FROM public.notification_templates
     WHERE code = $1`,
    [input.templateCode]
  );

  const tpl = tplRes.rows[0];
  const title = tpl && tpl.is_active ? renderTemplate(tpl.subject_template, vars) : input.fallbackTitle;
  const message = tpl && tpl.is_active ? renderTemplate(tpl.body_template, vars) : input.fallbackMessage;

  let emailStatus: "skipped" | "queued" | "sent" | "failed" = "skipped";
  let emailSentAt: Date | null = null;

  if (
    input.sendEmailIfConfigured !== false &&
    (!tpl || tpl.channel === "email" || tpl.channel === "both")
  ) {
    const userRes = await client.query<{
      email: string;
      notification_preferences: Record<string, boolean> | null;
    }>(
      `SELECT u.email, p.notification_preferences
       FROM public.users u
       LEFT JOIN public.user_profiles p ON p.user_id = u.id
       WHERE u.id = $1`,
      [input.userId]
    );
    const userRow = userRes.rows[0];
    if (userRow) {
      const prefs = userRow.notification_preferences ?? {};
      const shouldEmail =
        input.category === "security" ||
        input.category === "auth" ||
        prefs[`email_${input.category}s`] !== false;

      if (shouldEmail) {
        const result = await sendSmtpEmail(userRow.email, title, message);
        emailStatus = result;
        if (result === "sent") {
          emailSentAt = new Date();
        }
      }
    }
  }

  const inserted = await client.query<{ id: string }>(
    `INSERT INTO public.notifications (
      user_id, template_code, category, title, message, metadata, email_status, email_sent_at
    ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)
    RETURNING id`,
    [
      input.userId,
      input.templateCode,
      input.category,
      title,
      message,
      JSON.stringify(input.metadata ?? {}),
      emailStatus,
      emailSentAt,
    ]
  );

  return inserted.rows[0]!.id;
}
