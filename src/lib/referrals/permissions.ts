import type { AuthenticatedSession } from "@/lib/auth/session";
import { AppError } from "@/lib/security/http";

export interface ReferralAdminCapabilities {
  canViewCompleteHierarchy: boolean;
  canViewRestrictedUserReferrals: boolean;
  canViewFinancialDetails: boolean;
  canViewCommissions: boolean;
  canManageCommissions: boolean;
  canSuspendRewards: boolean;
  canManageMatchingRules: boolean;
  canManageEligibility: boolean;
  canManageHierarchyStructure: boolean;
  canViewAuditLogs: boolean;
  canExportHierarchy: boolean;
  isRestrictedSupportView: boolean;
  isReadOnly: boolean;
}

export function getReferralAdminCapabilities(
  session: AuthenticatedSession
): ReferralAdminCapabilities {
  const roles = new Set(session.roles);
  const isSuper = roles.has("super_admin");
  const isFinance = roles.has("finance_admin");
  const isCompliance = roles.has("compliance_officer");
  const isSupport = roles.has("support_admin");
  const isAuditor = roles.has("auditor");

  const hasAnyAdminRole = isSuper || isFinance || isCompliance || isSupport || isAuditor;
  if (!hasAnyAdminRole) {
    return {
      canViewCompleteHierarchy: false,
      canViewRestrictedUserReferrals: false,
      canViewFinancialDetails: false,
      canViewCommissions: false,
      canManageCommissions: false,
      canSuspendRewards: false,
      canManageMatchingRules: false,
      canManageEligibility: false,
      canManageHierarchyStructure: false,
      canViewAuditLogs: false,
      canExportHierarchy: false,
      isRestrictedSupportView: false,
      isReadOnly: true,
    };
  }

  const canViewCompleteHierarchy = isSuper || isFinance || isCompliance || isAuditor;
  const canViewFinancialDetails = isSuper || isFinance || isAuditor;
  const canViewCommissions = isSuper || isFinance || isCompliance || isAuditor;
  const canManageCommissions = isSuper || isFinance;
  const canSuspendRewards = isSuper || isFinance || isCompliance;
  const canManageMatchingRules = isSuper;
  const canManageEligibility = isSuper || isCompliance;
  const canManageHierarchyStructure = isSuper;
  const canViewAuditLogs = isSuper || isFinance || isCompliance || isAuditor;
  const canExportHierarchy = isSuper || isFinance || isCompliance || isAuditor;
  const isRestrictedSupportView = isSupport && !canViewCompleteHierarchy;
  const isReadOnly = !isSuper && !isFinance && !isCompliance;

  return {
    canViewCompleteHierarchy,
    canViewRestrictedUserReferrals: canViewCompleteHierarchy || isSupport,
    canViewFinancialDetails,
    canViewCommissions,
    canManageCommissions,
    canSuspendRewards,
    canManageMatchingRules,
    canManageEligibility,
    canManageHierarchyStructure,
    canViewAuditLogs,
    canExportHierarchy,
    isRestrictedSupportView,
    isReadOnly,
  };
}

export function assertHierarchyAccess(
  session: AuthenticatedSession,
  mode: "complete" | "restricted_user" | "export" | "commissions_read" | "commissions_manage" | "matching_rules" | "eligibility" | "structure"
): ReferralAdminCapabilities {
  const caps = getReferralAdminCapabilities(session);

  if (mode === "complete" && !caps.canViewCompleteHierarchy) {
    throw new AppError(
      "Access denied: your role does not have permission to inspect the complete platform referral hierarchy.",
      403,
      "HIERARCHY_ACCESS_DENIED"
    );
  }
  if (mode === "restricted_user" && !caps.canViewRestrictedUserReferrals) {
    throw new AppError(
      "Access denied: administrative referral inspection privileges are required.",
      403,
      "HIERARCHY_ACCESS_DENIED"
    );
  }
  if (mode === "export" && !caps.canExportHierarchy) {
    throw new AppError(
      "Access denied: hierarchy report export is not permitted for your role.",
      403,
      "HIERARCHY_EXPORT_DENIED"
    );
  }
  if (mode === "commissions_read" && !caps.canViewCommissions) {
    throw new AppError(
      "Access denied: commission management access is restricted to Super Admin, Finance Admin, Compliance Officer, or Auditor.",
      403,
      "COMMISSION_ACCESS_DENIED"
    );
  }
  if (mode === "commissions_manage" && !caps.canManageCommissions) {
    throw new AppError(
      "Access denied: only Super Admin or Finance Admin may execute financial commission settlements or reversals.",
      403,
      "COMMISSION_MANAGE_DENIED"
    );
  }
  if (mode === "matching_rules" && !caps.canManageMatchingRules) {
    throw new AppError(
      "Access denied: only Super Admin may modify matching qualification policies.",
      403,
      "MATCHING_POLICY_DENIED"
    );
  }
  if (mode === "eligibility" && !caps.canManageEligibility) {
    throw new AppError(
      "Access denied: only Super Admin or Compliance Officer may modify referral activity or qualification eligibility.",
      403,
      "ELIGIBILITY_MANAGE_DENIED"
    );
  }
  if (mode === "structure" && !caps.canManageHierarchyStructure) {
    throw new AppError(
      "Access denied: only Super Admin may authorize hierarchy sponsor changes.",
      403,
      "HIERARCHY_MUTATION_DENIED"
    );
  }

  return caps;
}
