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
