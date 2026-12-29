import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { validateCsrfOrigin } from "@/lib/security/csrf";
import { checkSharedRateLimit } from "@/lib/security/rate-limit";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(message: string, statusCode = 400, code = "BAD_REQUEST", details?: unknown) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

function sanitizeIp(raw: string): string | null {
  let candidate = raw.trim();
  if (!candidate) return null;
  // Strip IPv4 port if present (e.g., "1.2.3.4:56789")
  if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(candidate)) {
    candidate = candidate.split(":")[0]!;
  }
  // Strip brackets on IPv6 (e.g., "[::1]:1234")
  if (candidate.startsWith("[")) {
    const end = candidate.indexOf("]");
    if (end > 1) candidate = candidate.slice(1, end);
  }
  // Basic IPv4 / IPv6 sanity check so PostgreSQL ::inet never rejects malformed proxy headers
  if (/^[0-9a-fA-F:.]+$/.test(candidate) && candidate.length <= 45) {
    return candidate;
  }
  return null;
}

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0];
    const clean = first ? sanitizeIp(first) : null;
    if (clean) return clean;
  }
  const realIp = req.headers.get("x-real-ip");
  if (realIp) {
    const clean = sanitizeIp(realIp);
    if (clean) return clean;
  }
  return "127.0.0.1";
}

export function getUserAgent(req: NextRequest): string {
  return req.headers.get("user-agent")?.slice(0, 512) ?? "unknown";
}

export async function enforceApiSecurity(
  req: NextRequest,
  options?: { rateLimitKey?: string; maxRequests?: number; windowMs?: number; skipCsrf?: boolean }
): Promise<NextResponse | null> {
  if (!options?.skipCsrf) {
    const csrf = validateCsrfOrigin(req);
    if (!csrf.ok) {
      return NextResponse.json(
        { error: csrf.reason ?? "CSRF validation failed", code: "CSRF_REJECTED" },
        { status: 403 }
      );
    }
  }

  const ip = getClientIp(req);
  const key = `${options?.rateLimitKey ?? req.nextUrl.pathname}:${ip}`;
  const rl = await checkSharedRateLimit(key, options?.maxRequests ?? 60, options?.windowMs ?? 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: "Rate limit exceeded. Please retry later.",
        code: "RATE_LIMITED",
        retryAfterSeconds: rl.retryAfterSeconds,
      },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  return null;
}

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof AppError) {
    return NextResponse.json(
      {
        error: err.message,
        code: err.code,
        ...(err.details ? { details: err.details } : {}),
      },
      { status: err.statusCode }
    );
  }

  // Handle Zod schema validation errors cleanly as HTTP 400 with readable field messages
  if (
    err instanceof ZodError ||
    (typeof err === "object" &&
      err !== null &&
      "name" in err &&
      (err as { name?: string }).name === "ZodError" &&
      "issues" in err &&
      Array.isArray((err as { issues?: unknown[] }).issues))
  ) {
    const issues = (err as ZodError).issues;
    const messages = issues.map((issue) => {
      const field = issue.path.length > 0 ? String(issue.path[issue.path.length - 1]) : "";
      if (issue.message && !issue.message.startsWith("String must") && !issue.message.startsWith("Invalid")) {
        return issue.message;
      }
      if (field) {
        const label = field
          .replace(/([A-Z])/g, " $1")
          .replace(/_/g, " ")
          .replace(/^./, (c) => c.toUpperCase())
          .trim();
        return `${label}: ${issue.message}`;
      }
      return issue.message || "Invalid input.";
    });
    return NextResponse.json(
      {
        error: messages.join(" "),
        code: "VALIDATION_ERROR",
        details: issues.map((i) => ({ path: i.path, message: i.message })),
      },
      { status: 400 }
    );
  }

  if (err instanceof SyntaxError) {
    return NextResponse.json(
      { error: "Invalid request format.", code: "INVALID_JSON" },
      { status: 400 }
    );
  }

  // Handle PostgreSQL constraint errors gracefully without leaking internal schema secrets
  if (typeof err === "object" && err !== null && "code" in err) {
    const pgErr = err as { code?: string; message?: string };
    if (pgErr.code === "23505") {
      return NextResponse.json(
        { error: "A record with this unique identifier already exists.", code: "CONFLICT" },
        { status: 409 }
      );
    }
    if (pgErr.code === "23514") {
      return NextResponse.json(
        { error: "Operation violates financial or compliance integrity constraints.", code: "CONSTRAINT_VIOLATION" },
        { status: 400 }
      );
    }
  }

  console.error("[API Error]", err);
  return NextResponse.json(
    { error: "An internal server error occurred.", code: "INTERNAL_ERROR" },
    { status: 500 }
  );
}
