import type { PoolClient } from "pg";
import {
  buildDepositCreditedEmail,
  buildNotificationHtmlEmail,
  sendTransactionalEmail,
} from "@/lib/notifications/email";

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

function readStringField(
  vars: Record<string, string>,
  meta: Record<string, unknown>,
  ...keys: string[]
): string | null {
  for (const k of keys) {
    if (typeof vars[k] === "string" && vars[k].trim()) return vars[k].trim();
    const mv = meta[k];
    if (typeof mv === "string" && mv.trim()) return mv.trim();
    if (typeof mv === "number" && Number.isFinite(mv)) return String(mv);
  }
  return null;
}

export async function dispatchNotification(
  client: PoolClient,
  input: DispatchNotificationInput
): Promise<string> {
  const vars = input.variables ?? {};
  const meta = input.metadata ?? {};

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
      full_name: string | null;
      notification_preferences: Record<string, boolean> | null;
    }>(
      `SELECT u.email, p.full_name, p.notification_preferences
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

      if (shouldEmail && process.env.NODE_ENV !== "test") {
        let emailSubject = title;
        let emailText = message;
        let emailHtml: string;

        if (input.category === "deposit") {
          const built = buildDepositCreditedEmail({
            fullName: userRow.full_name,
            title,
            message,
            amountUsdt: readStringField(vars, meta, "amount", "amountUsdt"),
            network: readStringField(vars, meta, "network") || "BEP20",
            depositAddress: readStringField(vars, meta, "depositAddress"),
            txHash: readStringField(vars, meta, "txHash"),
            blockNumber: readStringField(vars, meta, "blockNumber"),
            confirmations: readStringField(vars, meta, "confirmations"),
            balanceAfter: readStringField(vars, meta, "balanceAfter"),
            referenceId: readStringField(vars, meta, "sessionId", "referenceId"),
            isPendingDetection: input.templateCode === "deposit_detected",
          });
          emailSubject = built.subject;
          emailText = built.text;
          emailHtml = built.html;
        } else {
          emailHtml = buildNotificationHtmlEmail({
            fullName: userRow.full_name,
            category: input.category,
            title,
            message,
            metadata: meta,
          });
        }

        const result = await sendTransactionalEmail({
          to: userRow.email,
          subject: emailSubject,
          text: emailText,
          html: emailHtml,
        });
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
      JSON.stringify(meta),
      emailStatus,
      emailSentAt,
    ]
  );

  return inserted.rows[0]!.id;
}
