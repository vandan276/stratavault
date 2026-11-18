import { NextRequest } from "next/server";
import { getEnv } from "@/lib/env";

/**
 * Validates Origin/Referer against allowed origins for state-changing requests
 * to prevent Cross-Site Request Forgery (CSRF) alongside SameSite=Lax/Strict cookies.
 */
export function validateCsrfOrigin(req: NextRequest): { ok: boolean; reason?: string } {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return { ok: true };
  }

  const env = getEnv();
  const allowed = env.CSRF_ALLOWED_ORIGINS.split(",")
    .map((o) => o.trim().toLowerCase())
    .filter(Boolean);

  const host = req.headers.get("host");
  if (host) {
    allowed.push(`http://${host.toLowerCase()}`, `https://${host.toLowerCase()}`);
  }

  const origin = req.headers.get("origin");
  if (origin) {
    if (!allowed.includes(origin.toLowerCase())) {
      return { ok: false, reason: `Disallowed request origin: ${origin}` };
    }
    return { ok: true };
  }

  const referer = req.headers.get("referer");
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin.toLowerCase();
      if (!allowed.includes(refOrigin)) {
        return { ok: false, reason: `Disallowed referer origin: ${refOrigin}` };
      }
      return { ok: true };
    } catch {
      return { ok: false, reason: "Malformed referer header" };
    }
  }

  // Allow non-browser API calls in development/tests when explicit Origin/Referer is absent
  // only if Sec-Fetch-Site isn't cross-site.
  const secFetchSite = req.headers.get("sec-fetch-site");
  if (secFetchSite === "cross-site") {
    return { ok: false, reason: "Cross-site fetch rejected" };
  }

  return { ok: true };
}
