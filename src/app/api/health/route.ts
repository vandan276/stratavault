import { NextResponse } from "next/server";
import { withPublicContext } from "@/lib/db/pool";
import { isSupabaseConfigured } from "@/lib/env";

export async function GET() {
  try {
    const dbResult = await withPublicContext(async (client) => {
      const res = await client.query<{ now: string }>(`SELECT NOW()::text AS now`);
      return res.rows[0]?.now ?? null;
    });

    return NextResponse.json({
      status: "ok",
      service: "stratavault",
      database: "connected",
      supabaseConfigured: isSupabaseConfigured(),
      timestamp: dbResult,
    });
  } catch (err) {
    console.error("[Health Check Error]", err);
    return NextResponse.json(
      { status: "degraded", database: "unavailable" },
      { status: 503 }
    );
  }
}
