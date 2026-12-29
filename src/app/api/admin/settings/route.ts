import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { withSystemContext } from "@/lib/db/pool";
import { recordAdminAction } from "@/lib/audit/logger";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

export async function GET() {
  try {
    await requirePermission("audit.read");
    const data = await withSystemContext(async (client) => {
      const settingsRes = await client.query(
        `SELECT setting_key, category, setting_value, description, is_public, updated_at::text
         FROM public.platform_settings
         ORDER BY category ASC, setting_key ASC`
      );
      const adminActionsRes = await client.query(
        `SELECT aa.id, u.email AS admin_email, aa.action_type, aa.target_type,
                aa.target_id, aa.reason, aa.created_at::text
         FROM public.admin_actions aa
         JOIN public.users u ON u.id = aa.admin_user_id
         ORDER BY aa.created_at DESC
         LIMIT 100`
      );
      const auditLogsRes = await client.query(
        `SELECT al.id, u.email AS actor_email, al.actor_role, al.event_type,
                al.resource_type, al.resource_id, al.severity, al.created_at::text
         FROM public.audit_logs al
         LEFT JOIN public.users u ON u.id = al.actor_user_id
         ORDER BY al.created_at DESC
         LIMIT 100`
      );
      return {
        settings: settingsRes.rows,
        adminActions: adminActionsRes.rows,
        auditLogs: auditLogsRes.rows,
      };
    });
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

const updateSettingSchema = z.object({
  settingKey: z.string().trim().min(2),
  settingValue: z.record(z.unknown()),
  reason: z.string().trim().min(3),
});

export async function PATCH(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, { rateLimitKey: "admin:settings:patch", maxRequests: 20 });
  if (blocked) return blocked;

  try {
    const session = await requirePermission("settings.manage");
    const body = await req.json();
    const parsed = updateSettingSchema.parse(body);

    await withSystemContext(async (client) => {
      const prevRes = await client.query<{ setting_value: Record<string, unknown> }>(
        `SELECT setting_value FROM public.platform_settings WHERE setting_key = $1 FOR UPDATE`,
        [parsed.settingKey]
      );
      await client.query(
        `UPDATE public.platform_settings
         SET setting_value = $1::jsonb, updated_by = $2
         WHERE setting_key = $3`,
        [JSON.stringify(parsed.settingValue), session.userId, parsed.settingKey]
      );
      await recordAdminAction(client, {
        adminUserId: session.userId,
        actionType: "platform_setting_updated",
        targetType: "platform_setting",
        targetId: parsed.settingKey,
        reason: parsed.reason,
        previousState: prevRes.rows[0]?.setting_value ?? null,
        newState: parsed.settingValue,
      });
    });

    return NextResponse.json({ updated: true, settingKey: parsed.settingKey });
  } catch (err) {
    return handleApiError(err);
  }
}
