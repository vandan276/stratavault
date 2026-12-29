import fs from "node:fs";
import path from "node:path";
import { ensureWithdrawalMigration0015 } from "@/lib/withdrawals/ensure-migration";
import { ensureLedgerDeleteTriggerSupport } from "@/lib/ledger/engine";
import { closePool, withSystemContext } from "@/lib/db/pool";
import { inspectMasterWalletSignerConfig } from "@/lib/bep20-gateway/hd-wallet";

async function main() {
  if (!process.env.DATABASE_URL) {
    console.log("[migration-0015] No DATABASE_URL configured in build env; skipping.");
    return;
  }

  // Only auto-apply against remote DB during Vercel production builds (or when explicitly requested)
  const shouldRun =
    process.env.VERCEL_ENV === "production" ||
    process.env.FORCE_ENSURE_MIGRATION_0015 === "true";

  if (!shouldRun) {
    console.log("[migration-0015] Non-production build; skipping remote migration check.");
    return;
  }

  const res = await ensureWithdrawalMigration0015();
  let ledgerDeleteGuardReady = false;
  try {
    await withSystemContext(async (client) => {
      await ensureLedgerDeleteTriggerSupport(client);
    });
    ledgerDeleteGuardReady = true;
  } catch (err) {
    console.warn(
      "[migration-0016] Ledger delete trigger check skipped:",
      err instanceof Error ? err.message : err
    );
  }
  try {
    // 0017: ensure the 3 active investment plans (3%/50d, 5%/28d, 7%/20d) exist
    const sql0017 = fs.readFileSync(
      path.join(process.cwd(), "supabase/migrations/0017_add_three_investment_plans.sql"),
      "utf8"
    );
    const upserted = await withSystemContext((client) => client.query(sql0017));
    console.log(`[migration-0017] Plans upserted: ${upserted.rowCount ?? 0}`);
  } catch (err) {
    console.error(
      "[migration-0017] FAILED to upsert 3 plans:",
      err instanceof Error ? err.message : err
    );
  }
  try {
    // 0018: close the 7% / 20-day / 10-50,000 USDT plan to new investments (re-checked each deploy)
    const sql = fs.readFileSync(
      path.join(process.cwd(), "supabase/migrations/0018_retire_7pct_20d_10_50000_plan.sql"),
      "utf8"
    );
    const paused = await withSystemContext((client) => client.query(sql));
    console.log(`[migration-0018] Plans paused: ${paused.rowCount ?? 0}`);
  } catch (err) {
    console.error(
      "[migration-0018] FAILED to pause 7% plan:",
      err instanceof Error ? err.message : err
    );
  }
  try {
    // 0019: ensure registration_otp_challenges table & RLS exist for email OTP registration
    const sql0019 = fs.readFileSync(
      path.join(process.cwd(), "supabase/migrations/0019_registration_otp.sql"),
      "utf8"
    );
    await withSystemContext((client) => client.query(sql0019));
    console.log("[migration-0019] Registration OTP table ensured.");
  } catch (err) {
    console.error(
      "[migration-0019] FAILED to ensure registration OTP table:",
      err instanceof Error ? err.message : err
    );
  }
  try {
    // 0020: one-time safe purge of zero-balance bot accounts created above SV-100059 before 2026-12-04T07:35Z
    const sql0020 = fs.readFileSync(
      path.join(process.cwd(), "supabase/migrations/0020_purge_bot_users_above_100059.sql"),
      "utf8"
    );
    const stats = await withSystemContext(async (client) => {
      const beforeRes = await client.query<{ total: string; above_59: string }>(
        `SELECT
           COUNT(*)::text AS total,
           COUNT(*) FILTER (WHERE member_id ~ '^SV-[0-9]+$' AND SUBSTRING(member_id FROM 4)::BIGINT > 100059)::text AS above_59
         FROM public.users`
      );
      await client.query(sql0020);
      const afterRes = await client.query<{ total: string; above_59: string; max_id: string | null }>(
        `SELECT
           COUNT(*)::text AS total,
           COUNT(*) FILTER (WHERE member_id ~ '^SV-[0-9]+$' AND SUBSTRING(member_id FROM 4)::BIGINT > 100059)::text AS above_59,
           MAX(SUBSTRING(member_id FROM 4)::BIGINT)::text AS max_id
         FROM public.users
         WHERE member_id ~ '^SV-[0-9]+$'`
      );
      return { before: beforeRes.rows[0], after: afterRes.rows[0] };
    });
    console.log("[migration-0020] Bot purge summary:", JSON.stringify(stats));
  } catch (err) {
    console.error(
      "[migration-0020] FAILED to purge bot accounts:",
      err instanceof Error ? err.message : err
    );
  }
  try {
    // 0021: shared API rate-limit counters; row rules on schema_migrations
    const sql0021 = fs.readFileSync(
      path.join(
        process.cwd(),
        "supabase/migrations/0021_shared_rate_limits_and_lock_migrations_table.sql"
      ),
      "utf8"
    );
    await withSystemContext((client) => client.query(sql0021));
    console.log("[migration-0021] Shared rate limits ready; schema_migrations locked.");
  } catch (err) {
    console.error(
      "[migration-0021] FAILED:",
      err instanceof Error ? err.message : err
    );
  }
  const signer = inspectMasterWalletSignerConfig();

  console.log(
    "[migration-0015] Status:",
    JSON.stringify({
      applied: res.applied,
      newlyApplied: res.newlyApplied,
      ledgerDeleteGuardReady,
      error: res.error ?? null,
      masterSignerConfigured: signer.configured,
      masterSignerSource: signer.source,
      masterSignerReason: signer.configured ? null : (signer.reason ?? null),
    })
  );
}

main()
  .catch((err) => {
    console.error("[migration-0015] Non-fatal build hook error:", err instanceof Error ? err.message : err);
  })
  .finally(async () => {
    await closePool().catch(() => undefined);
  });
