import fs from "node:fs";
import path from "node:path";
import { runDepositMonitorCycle } from "@/lib/deposits/service";
import { closePool } from "@/lib/db/pool";

function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  for (const rawLine of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const idx = line.indexOf("=");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();
    if (!(key in process.env)) process.env[key] = val;
  }
}

async function main() {
  const root = process.cwd();
  loadEnvFile(path.join(root, ".env.local"));
  loadEnvFile(path.join(root, ".env"));

  const intervalMs = Number(process.env.WORKER_POLL_INTERVAL_MS || 15000);
  const runOnce = process.argv.includes("--once");

  console.log(`[worker] Starting blockchain deposit monitor (interval=${intervalMs}ms, once=${runOnce})`);

  const tick = async () => {
    try {
      const results = await runDepositMonitorCycle();
      if (results.length > 0) {
        console.log(`[worker] Processed ${results.length} deposit(s):`, JSON.stringify(results));
      }
    } catch (err) {
      console.error("[worker] Cycle error:", err);
    }
  };

  await tick();

  if (runOnce) {
    await closePool();
    return;
  }

  const timer = setInterval(tick, intervalMs);
  const shutdown = async () => {
    clearInterval(timer);
    await closePool();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch(async (err) => {
  console.error("[worker] Fatal error:", err);
  await closePool();
  process.exit(1);
});
