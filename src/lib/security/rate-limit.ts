import { createHash } from "node:crypto";
import { withSystemContext } from "@/lib/db/pool";

interface RateLimitEntry {
  timestamps: number[];
}

declare global {
  var __stratavaultRateLimiter: Map<string, RateLimitEntry> | undefined;
}

function getStore(): Map<string, RateLimitEntry> {
  if (!globalThis.__stratavaultRateLimiter) {
    globalThis.__stratavaultRateLimiter = new Map<string, RateLimitEntry>();
  }
  return globalThis.__stratavaultRateLimiter;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Sliding-window limiter held in this server instance's memory.
 * API routes use checkSharedRateLimit, which adds a count shared by all instances.
 */
export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const windowStart = now - windowMs;
  const store = getStore();
  const existing = store.get(key) ?? { timestamps: [] };
  const validTimestamps = existing.timestamps.filter((t) => t > windowStart);

  if (validTimestamps.length >= maxRequests) {
    const oldest = validTimestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    store.set(key, { timestamps: validTimestamps });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  validTimestamps.push(now);
  store.set(key, { timestamps: validTimestamps });

  // Periodic cleanup to avoid unbounded map growth
  if (store.size > 10000) {
    for (const [k, entry] of store.entries()) {
      if (entry.timestamps.every((t) => t <= windowStart)) {
        store.delete(k);
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - validTimestamps.length),
    retryAfterSeconds: 0,
  };
}

/**
 * Rate limit shared across all server instances through PostgreSQL.
 * Memory is checked first so a client already blocked here costs no query. If the
 * database is unavailable, the in-memory result still applies.
 */
export async function checkSharedRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<RateLimitResult> {
  const local = checkRateLimit(key, maxRequests, windowMs);
  if (!local.allowed) return local;

  // Hashed so client IPs are not stored in the table
  const bucketKey = createHash("sha256").update(key).digest("hex");

  try {
    const { hits, retry_after } = await withSystemContext(async (client) => {
      const res = await client.query<{ hits: number; retry_after: number }>(
        `INSERT INTO public.api_rate_limits AS rl (bucket_key, hits, expires_at)
         VALUES ($1, 1, clock_timestamp() + $2::double precision * INTERVAL '1 millisecond')
         ON CONFLICT (bucket_key) DO UPDATE SET
           hits = CASE WHEN rl.expires_at <= clock_timestamp() THEN 1 ELSE rl.hits + 1 END,
           expires_at = CASE WHEN rl.expires_at <= clock_timestamp()
                             THEN EXCLUDED.expires_at ELSE rl.expires_at END
         RETURNING hits,
           GREATEST(1, CEIL(EXTRACT(EPOCH FROM expires_at - clock_timestamp())))::int AS retry_after`,
        [bucketKey, windowMs]
      );
      return res.rows[0]!;
    });

    // Occasionally clear expired counters; a failure here must not affect the request
    if (Math.random() < 0.01) {
      await withSystemContext((client) =>
        client.query(
          `DELETE FROM public.api_rate_limits WHERE bucket_key IN (
             SELECT bucket_key FROM public.api_rate_limits
             WHERE expires_at <= clock_timestamp() LIMIT 1000 FOR UPDATE SKIP LOCKED
           )`
        )
      ).catch(() => undefined);
    }

    const allowed = hits <= maxRequests;
    return {
      allowed,
      remaining: Math.max(0, maxRequests - hits),
      retryAfterSeconds: allowed ? 0 : retry_after,
    };
  } catch (err) {
    console.error(
      "[rate-limit] Shared limiter unavailable, using in-memory limit:",
      err instanceof Error ? err.message : err
    );
    return local;
  }
}

export function clearRateLimitForTesting(): void {
  getStore().clear();
}
