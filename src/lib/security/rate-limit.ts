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
 * Sliding-window in-memory rate limiter for API routes and auth endpoints.
 * For multi-instance deployments, swap backing store to Redis without changing callers.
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

export function clearRateLimitForTesting(): void {
  getStore().clear();
}
