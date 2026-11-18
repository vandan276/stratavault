import type { PoolClient } from "pg";

export interface AuditLogInput {
  actorUserId?: string | null;
  actorRole: string;
  eventType: string;
  resourceType: string;
  resourceId?: string | null;
  severity?: "info" | "warning" | "critical";
  details?: Record<string, unknown>;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function recordAuditLog(
  client: PoolClient,
  input: AuditLogInput
): Promise<void> {
  await client.query(
    `INSERT INTO public.audit_logs (
      actor_user_id, actor_role, event_type, resource_type, resource_id,
      severity, details, ip_address, user_agent
    ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::inet, $9)`,
    [
      input.actorUserId ?? null,
      input.actorRole,
      input.eventType,
      input.resourceType,
      input.resourceId ?? null,
      input.severity ?? "info",
      JSON.stringify(input.details ?? {}),
      input.ipAddress ?? null,
      input.userAgent ?? null,
    ]
  );
}

export interface AdminActionInput {
  adminUserId: string;
  actionType: string;
  targetType: string;
  targetId: string;
  reason?: string | null;
  previousState?: Record<string, unknown> | null;
  newState?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function recordAdminAction(
  client: PoolClient,
  input: AdminActionInput
): Promise<void> {
  await client.query(
    `INSERT INTO public.admin_actions (
      admin_user_id, action_type, target_type, target_id,
      reason, previous_state, new_state, ip_address, user_agent
    ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::inet, $9)`,
    [
      input.adminUserId,
      input.actionType,
      input.targetType,
      input.targetId,
      input.reason ?? null,
      input.previousState ? JSON.stringify(input.previousState) : null,
      input.newState ? JSON.stringify(input.newState) : null,
      input.ipAddress ?? null,
      input.userAgent ?? null,
    ]
  );

  await recordAuditLog(client, {
    actorUserId: input.adminUserId,
    actorRole: "admin",
    eventType: `admin.${input.actionType}`,
    resourceType: input.targetType,
    resourceId: input.targetId,
    severity: "info",
    details: { reason: input.reason ?? null },
    ipAddress: input.ipAddress,
    userAgent: input.userAgent,
  });
}
