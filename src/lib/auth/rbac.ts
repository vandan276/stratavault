import type { AuthenticatedSession, SystemRoleCode } from "@/lib/auth/session";
import { AppError } from "@/lib/security/http";

export const ADMIN_ROLES: SystemRoleCode[] = [
  "super_admin",
  "finance_admin",
  "compliance_officer",
  "support_admin",
  "auditor",
];

export function hasRole(session: AuthenticatedSession, role: SystemRoleCode): boolean {
  return session.roles.includes(role);
}

export function isAdminSession(session: AuthenticatedSession): boolean {
  return session.roles.some((r) => ADMIN_ROLES.includes(r));
}

export function hasPermission(session: AuthenticatedSession, permission: string): boolean {
  if (session.roles.includes("super_admin")) return true;
  return session.permissions.includes(permission);
}

export function assertPermission(session: AuthenticatedSession, permission: string): void {
  if (!hasPermission(session, permission)) {
    throw new AppError(
      `Access denied: permission '${permission}' is required.`,
      403,
      "FORBIDDEN"
    );
  }
}

export function assertRole(session: AuthenticatedSession, allowed: SystemRoleCode[]): void {
  if (!session.roles.some((r) => allowed.includes(r))) {
    throw new AppError(
      "Access denied for your administrative role.",
      403,
      "FORBIDDEN"
    );
  }
}
