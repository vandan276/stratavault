import { Badge } from "@/components/ui/badge";

const VERIFIED_STATUSES = new Set([
  "verified",
  "approved",
  "active",
  "confirmed",
  "credited",
  "completed",
  "matched",
  "posted",
  "clear",
  "resolved_clear",
  "allowed",
  "healthy",
  "qualified",
  "eligible",
]);

const FAILED_STATUSES = new Set([
  "failed",
  "rejected",
  "suspended",
  "locked",
  "closed",
  "reversed",
  "blocked",
  "escalated_sar",
  "discrepancy_detected",
  "cancelled",
  "restricted",
  "expired",
  "down",
  "reorged",
  "ineligible",
]);

const WARNING_STATUSES = new Set([
  "created",
  "waiting for payment",
  "pending",
  "pending_verification",
  "pending_review",
  "under review",
  "under_review",
  "awaiting payment",
  "confirming",
  "detected",
  "initiated",
  "draft",
  "investigating",
  "unverified",
  "open",
  "scheduled",
  "pending_funding_check",
  "degraded",
  "unconfigured",
  "broadcasted",
  "partially qualified",
  "not qualified",
  "unqualified",
]);

export function StatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  if (VERIFIED_STATUSES.has(normalized)) {
    return (
      <Badge variant="verified">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
        {status}
      </Badge>
    );
  }
  if (FAILED_STATUSES.has(normalized)) {
    return (
      <Badge variant="failed">
        <span className="h-1.5 w-1.5 rounded-full bg-red-600 dark:bg-red-400" />
        {status}
      </Badge>
    );
  }
  if (WARNING_STATUSES.has(normalized)) {
    return (
      <Badge variant="warning">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-600 dark:bg-amber-400" />
        {status}
      </Badge>
    );
  }
  return (
    <Badge variant="default">
      <span className="h-1.5 w-1.5 rounded-full bg-[#166534] dark:bg-[#b8f22c]" />
      {status}
    </Badge>
  );
}
