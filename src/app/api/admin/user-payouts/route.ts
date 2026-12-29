import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAnyAdminRole } from "@/lib/auth/session";
import { withSystemContext } from "@/lib/db/pool";
import { recordAuditLog } from "@/lib/audit/logger";
import { toCsvCell } from "@/lib/reports/csv";
import {
  DETAIL_LIMIT,
  getUserPayoutHistory,
  listUserPayouts,
  PAYOUT_FILTERS,
  PAYOUT_SORTS,
  type PayoutSort,
} from "@/lib/reports/user-payouts";
import { handleApiError } from "@/lib/security/http";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

const querySchema = z.object({
  userId: z.string().uuid().optional(),
  q: z.string().max(200).optional(),
  filter: z.enum(PAYOUT_FILTERS).default("all"),
  sort: z.enum(PAYOUT_SORTS as [PayoutSort, ...PayoutSort[]]).default("withdrawn"),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  format: z.enum(["json", "csv"]).default("json"),
});

const CSV_COLUMNS = [
  ["member_id", "User ID"],
  ["full_name", "Name"],
  ["email", "Email"],
  ["invested", "Invested now (USDT)"],
  ["interest", "Interest received (USDT)"],
  ["interest_payments", "Interest payments"],
  ["withdrawn", "Withdrawn (USDT)"],
  ["withdrawn_interest", "Withdrawn from interest (USDT)"],
  ["withdrawn_referral", "Withdrawn from referral (USDT)"],
  ["withdrawn_main", "Withdrawn from main wallet (USDT)"],
  ["withdrawal_count", "Completed withdrawals"],
  ["pending", "Pending withdrawals (USDT)"],
  ["roi_balance", "Interest wallet balance (USDT)"],
  ["last_withdrawal_at", "Last withdrawal"],
] as const;

export async function GET(req: NextRequest) {
  try {
    const session = await requireAnyAdminRole(["super_admin"]);
    const params = querySchema.parse(Object.fromEntries(req.nextUrl.searchParams));

    if (params.userId) {
      const userId = params.userId;
      const history = await withSystemContext((client) => getUserPayoutHistory(client, userId));
      return NextResponse.json({ ...history, limit: DETAIL_LIMIT });
    }

    if (params.format === "csv") {
      const { rows } = await withSystemContext(async (client) => {
        await recordAuditLog(client, {
          actorUserId: session.userId,
          actorRole: session.primaryRole,
          eventType: "admin.report_exported",
          resourceType: "report",
          resourceId: "user-payouts.csv",
        });
        return listUserPayouts(client, { query: params.q, filter: params.filter, sort: params.sort });
      });
      const lines = [
        CSV_COLUMNS.map(([, label]) => toCsvCell(label)).join(","),
        ...rows.map((row) => CSV_COLUMNS.map(([key]) => toCsvCell(row[key])).join(",")),
      ];
      return new NextResponse(lines.join("\n"), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="royalty7-user-payouts.csv"',
        },
      });
    }

    const { rows, totals } = await withSystemContext((client) =>
      listUserPayouts(client, {
        query: params.q,
        filter: params.filter,
        sort: params.sort,
        limit: PAGE_SIZE,
        offset: (params.page - 1) * PAGE_SIZE,
      })
    );
    return NextResponse.json({
      rows,
      totals,
      page: params.page,
      totalPages: Math.max(1, Math.ceil(totals.users / PAGE_SIZE)),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
