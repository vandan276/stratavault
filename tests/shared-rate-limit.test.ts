import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";

function loadEnv() {
  const file = path.resolve(import.meta.dirname, "../.env.local");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !(m[1]! in process.env)) process.env[m[1]!] = m[2]!.trim().replace(/^["']|["']$/g, "");
  }
}
loadEnv();

import * as pool from "@/lib/db/pool";
import { checkSharedRateLimit, clearRateLimitForTesting } from "@/lib/security/rate-limit";

// Clearing the in-memory map simulates the request landing on a fresh server instance.
async function hitFromNewInstance(key: string, max: number, windowMs: number) {
  clearRateLimitForTesting();
  return checkSharedRateLimit(key, max, windowMs);
}

describe("Shared rate limiter", () => {
  afterAll(async () => {
    await pool.closePool();
  });

  it("enforces one limit across server instances", async () => {
    const key = `test:${randomUUID()}`;
    expect((await hitFromNewInstance(key, 2, 60_000)).allowed).toBe(true);
    expect((await hitFromNewInstance(key, 2, 60_000)).allowed).toBe(true);
    const third = await hitFromNewInstance(key, 2, 60_000);
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSeconds).toBeGreaterThan(0);
    expect(third.retryAfterSeconds).toBeLessThanOrEqual(60);
  });

  it("counts simultaneous requests correctly", async () => {
    const key = `test:${randomUUID()}`;
    clearRateLimitForTesting();
    const results = await Promise.all(
      Array.from({ length: 10 }, () => {
        clearRateLimitForTesting();
        return checkSharedRateLimit(key, 4, 60_000);
      })
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(4);
  });

  it("resets after the window ends", async () => {
    const key = `test:${randomUUID()}`;
    expect((await hitFromNewInstance(key, 1, 300)).allowed).toBe(true);
    expect((await hitFromNewInstance(key, 1, 300)).allowed).toBe(false);
    await new Promise((r) => setTimeout(r, 400));
    expect((await hitFromNewInstance(key, 1, 300)).allowed).toBe(true);
  });

  it("falls back to the in-memory limit when the database is down", async () => {
    const spy = vi.spyOn(pool, "withSystemContext").mockRejectedValue(new Error("db down"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    clearRateLimitForTesting();
    const key = `test:${randomUUID()}`;
    expect((await checkSharedRateLimit(key, 1, 60_000)).allowed).toBe(true);
    expect((await checkSharedRateLimit(key, 1, 60_000)).allowed).toBe(false);
    spy.mockRestore();
    log.mockRestore();
  });
});
