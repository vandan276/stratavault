import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { requirePermission } from "@/lib/auth/session";
import { withSystemContext } from "@/lib/db/pool";
import { recordAuditLog } from "@/lib/audit/logger";
import { handleApiError } from "@/lib/security/http";

type ReportKind =
  | "daily"
  | "weekly"
  | "monthly"
  | "users"
  | "deposits"
  | "withdrawals"
  | "financial"
  | "referrals";

function toCsvCell(val: unknown): string {
  const s = val === null || val === undefined ? "" : String(val);
  // Mitigate CSV formula injection
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(req: NextRequest) {
  try {
    const session = await requirePermission("reports.export");
    const kind = (req.nextUrl.searchParams.get("kind") ?? "financial") as ReportKind;
    const format = (req.nextUrl.searchParams.get("format") ?? "json") as
      | "json"
      | "csv"
      | "xlsx";

    const rows = await withSystemContext(async (client) => {
      await recordAuditLog(client, {
        actorUserId: session.userId,
        actorRole: session.primaryRole,
        eventType: "admin.report_exported",
        resourceType: "report",
        resourceId: `${kind}.${format}`,
      });

      if (kind === "users") {
        const res = await client.query(
          `SELECT u.id, u.email, u.status, p.full_name, p.country_code,
                  p.kyc_status, COALESCE(w.available_balance, 0)::text AS available_usdt,
                  u.created_at::text
           FROM public.users u
           JOIN public.user_profiles p ON p.user_id = u.id
           LEFT JOIN public.wallets w ON w.user_id = u.id AND w.currency = 'USDT'
           ORDER BY u.created_at DESC`
        );
        return res.rows;
      }

      if (kind === "deposits") {
        const res = await client.query(
          `SELECT d.id, u.email, d.network, d.expected_amount::text, d.received_amount::text,
                  d.tx_hash, d.confirmations, d.status, d.discrepancy_type, d.created_at::text
           FROM public.crypto_deposits d
           JOIN public.users u ON u.id = d.user_id
           ORDER BY d.created_at DESC`
        );
        return res.rows;
      }

      if (kind === "withdrawals") {
        const res = await client.query(
          `SELECT w.id, u.email, w.network, w.amount::text, w.fee_amount::text,
                  w.net_amount::text, w.destination_address, w.status, w.tx_hash, w.created_at::text
           FROM public.crypto_withdrawals w
           JOIN public.users u ON u.id = w.user_id
           ORDER BY w.created_at DESC`
        );
        return res.rows;
      }

      if (kind === "referrals") {
        const res = await client.query(
          `SELECT r.id, u_ben.email AS beneficiary, u_src.email AS source_user,
                  r.level, r.activity_type, r.funding_source_reference,
                  r.reward_amount::text, r.status, r.created_at::text
           FROM public.referral_rewards r
           JOIN public.users u_ben ON u_ben.id = r.beneficiary_user_id
           JOIN public.users u_src ON u_src.id = r.source_user_id
           ORDER BY r.created_at DESC`
        );
        return res.rows;
      }

      if (kind === "daily" || kind === "weekly" || kind === "monthly") {
        const interval =
          kind === "daily" ? "1 day" : kind === "weekly" ? "7 days" : "30 days";
        const res = await client.query(
          `SELECT
            lt.transaction_type,
            COUNT(*)::int AS tx_count,
            COALESCE(SUM(lt.amount), 0)::text AS total_volume_usdt,
            $1::text AS window_period
           FROM public.ledger_transactions lt
           WHERE lt.created_at >= NOW() - $1::interval
           GROUP BY lt.transaction_type
           ORDER BY lt.transaction_type ASC`,
          [interval]
        );
        return res.rows;
      }

      // Default: financial ledger report
      const res = await client.query(
        `SELECT lt.id, lt.reference_id, lt.transaction_type, lt.amount::text,
                lt.currency, lt.status, lt.description, lt.created_at::text
         FROM public.ledger_transactions lt
         ORDER BY lt.created_at DESC
         LIMIT 500`
      );
      return res.rows;
    });

    if (format === "json") {
      return NextResponse.json({ kind, count: rows.length, rows });
    }

    const headers = rows[0] ? Object.keys(rows[0]) : ["empty"];

    if (format === "csv") {
      const lines = [
        headers.map(toCsvCell).join(","),
        ...rows.map((r) => headers.map((h) => toCsvCell(r[h])).join(",")),
      ];
      return new NextResponse(lines.join("\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="stratavault-${kind}-report.csv"`,
        },
      });
    }

    // Excel (.xlsx) via ExcelJS
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "StrataVault Reporting Engine";
    const sheet = workbook.addWorksheet(kind.toUpperCase());
    sheet.addRow(headers);
    for (const row of rows) {
      sheet.addRow(headers.map((h) => row[h] ?? ""));
    }
    const buf = await workbook.xlsx.writeBuffer();
    return new NextResponse(Buffer.from(buf), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="stratavault-${kind}-report.xlsx"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
