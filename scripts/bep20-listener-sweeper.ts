import fs from "node:fs";
import path from "node:path";
import { scanActiveBep20Sessions } from "@/lib/bep20-gateway/listener";
import {
  processPendingSweeps,
  reclaimAllUniqueAddressesBnbToMaster,
} from "@/lib/bep20-gateway/sweeper";
import { getPool } from "@/lib/db/pool";

function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^"(.*)"$/, "$1");
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.join(process.cwd(), ".env.local"));
loadEnvFile(path.join(process.cwd(), ".env"));

const POLL_MS = Number(process.env.BEP20_WORKER_POLL_MS || 5000);
const DAILY_BNB_RECLAIM_INTERVAL_MS = 24 * 60 * 60 * 1000;
let lastBnbReclaimAt = 0;
let shuttingDown = false;

async function runCycle() {
  const started = Date.now();
  try {
    const summary = await scanActiveBep20Sessions();
    const extraSweeps = await processPendingSweeps(10);

    if (Date.now() - lastBnbReclaimAt >= DAILY_BNB_RECLAIM_INTERVAL_MS) {
      lastBnbReclaimAt = Date.now();
      const bnbSweep = await reclaimAllUniqueAddressesBnbToMaster().catch((err) => {
        console.error("[bep20-worker] daily BNB reclaim failed:", err);
        return null;
      });
      if (bnbSweep && bnbSweep.reclaimedCount > 0) {
        console.log(
          `[bep20-worker] daily BNB reclaim complete: ${bnbSweep.totalReclaimedBnb} BNB from ${bnbSweep.reclaimedCount} address(es) -> Master Wallet`
        );
      }
    }
    const ms = Date.now() - started;

    if (
      summary.sessionsScanned > 0 ||
      summary.transfersDetected > 0 ||
      summary.sessionsCredited > 0 ||
      summary.sweepsTriggered > 0 ||
      extraSweeps.length > 0 ||
      summary.errors.length > 0
    ) {
      console.log(
        `[bep20-worker] block=${summary.latestBlock ?? "-"} scanned=${summary.sessionsScanned} detected=${summary.transfersDetected} credited=${summary.sessionsCredited} sweeps=${summary.sweepsTriggered + extraSweeps.length} expired=${summary.expiredCount} (${ms}ms)`
      );
      if (summary.errors.length > 0) {
        console.warn("[bep20-worker] warnings:", summary.errors);
      }
    }
  } catch (err) {
    console.error("[bep20-worker] cycle failed:", err);
  }
}

async function main() {
  console.log(
    `[bep20-worker] Starting BSC Mainnet (Chain 56) USDT BEP-20 Listener & Auto-Sweep Worker (interval=${POLL_MS}ms)...`
  );

  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log("[bep20-worker] Shutting down gracefully...");
    await getPool().end().catch(() => {});
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  while (!shuttingDown) {
    await runCycle();
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

main().catch((err) => {
  console.error("[bep20-worker] Fatal error:", err);
  process.exit(1);
});
