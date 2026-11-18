import ExcelJS from "exceljs";
import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth/session";
import { withSystemContext } from "@/lib/db/pool";
import { handleApiError } from "@/lib/security/http";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("reports.export");

    const format = req.nextUrl.searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
    const network = req.nextUrl.searchParams.get("network")?.trim() ?? "";
    const status = req.nextUrl.searchParams.get("status")?.trim() ?? "";
    const userId = req.nextUrl.searchParams.get("userId")?.trim() ?? "";
    const txHash = req.nextUrl.searchParams.get("txHash")?.trim() ?? "";
    const dateFrom = req.nextUrl.searchParams.get("dateFrom")?.trim() ?? "";
    const dateTo = req.nextUrl.searchParams.get("dateTo")?.trim() ?? "";

    const rows = await withSystemContext(async (client) => {
      const res = await client.query<{
        payment_reference: string;
        user_id: string;
        user_email: string;
        network_code: string;
        token_symbol: string;
        deposit_address: string;
        expected_amount: string | null;
        received_amount: string | null;
        tx_hash: string | null;
        confirmations: number;
        required_confirmations: number;
        status: string;
        discrepancy_type: string;
        created_at: string;
        credited_at: string | null;
      }>(
        `SELECT dr.payment_reference, dr.user_id, u.email AS user_email,
                dr.network_code, dr.token_symbol, dr.deposit_address,
                dr.expected_amount::text, dr.received_amount::text, dr.tx_hash,
                dr.confirmations, dr.required_confirmations, dr.status,
                dr.discrepancy_type, dr.created_at::text, dr.credited_at::text
         FROM public.crypto_deposit_requests dr
         JOIN public.users u ON u.id = dr.user_id
         WHERE ($1 = '' OR dr.network_code = $1)
           AND ($2 = '' OR dr.status = $2)
           AND ($3 = '' OR dr.user_id::text ILIKE $4 OR u.email ILIKE $4)
           AND ($5 = '' OR COALESCE(dr.tx_hash, '') ILIKE $6 OR dr.payment_reference ILIKE $6)
           AND ($7 = '' OR dr.created_at >= $7::date)
           AND ($8 = '' OR dr.created_at < ($8::date + INTERVAL '1 day'))
         ORDER BY dr.created_at DESC
         LIMIT 5000`,
        [network, status, userId, `%${userId}%`, txHash, `%${txHash}%`, dateFrom, dateTo]
      );
      return res.rows;
    });

    if (format === "xlsx") {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet("Crypto Payments");
      ws.columns = [
        { header: "Payment Reference", key: "payment_reference", width: 22 },
        { header: "User ID", key: "user_id", width: 38 },
        { header: "User Email", key: "user_email", width: 28 },
        { header: "Network", key: "network_code", width: 10 },
        { header: "Asset", key: "token_symbol", width: 8 },
        { header: "Deposit Address", key: "deposit_address", width: 44 },
        { header: "Expected USDT", key: "expected_amount", width: 16 },
        { header: "Received USDT", key: "received_amount", width: 16 },
        { header: "Tx Hash", key: "tx_hash", width: 68 },
        { header: "Confirmations", key: "confirmations", width: 14 },
        { header: "Status", key: "status", width: 18 },
        { header: "Discrepancy", key: "discrepancy_type", width: 18 },
        { header: "Created At", key: "created_at", width: 26 },
        { header: "Credited At", key: "credited_at", width: 26 },
      ];
      ws.addRows(rows);
      const buffer = await wb.xlsx.writeBuffer();
      return new NextResponse(buffer, {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": 'attachment; filename="stratavault-crypto-payments.xlsx"',
        },
      });
    }

    const csvEscape = (v: unknown) => {
      const s = v === null || v === undefined ? "" : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const headers = [
      "Payment Reference",
      "User ID",
      "User Email",
      "Network",
      "Asset",
      "Deposit Address",
      "Expected USDT",
      "Received USDT",
      "Tx Hash",
      "Confirmations",
      "Required Confirmations",
      "Status",
      "Discrepancy",
      "Created At",
      "Credited At",
    ];

    const lines = [
      headers.join(","),
      ...rows.map((r) =>
        [
          r.payment_reference,
          r.user_id,
          r.user_email,
          r.network_code,
          r.token_symbol,
          r.deposit_address,
          r.expected_amount,
          r.received_amount,
          r.tx_hash,
          r.confirmations,
          r.required_confirmations,
          r.status,
          r.discrepancy_type,
          r.created_at,
          r.credited_at,
        ]
          .map(csvEscape)
          .join(",")
      ),
    ];

    return new NextResponse(lines.join("\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="stratavault-crypto-payments.csv"',
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
