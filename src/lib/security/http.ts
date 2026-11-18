import { NextRequest, NextResponse } from "next/server";
import { validateCsrfOrigin } from "@/lib/security/csrf";
import { checkRateLimit } from "@/lib/security/rate-limit";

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

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "127.0.0.1";
}

export function getUserAgent(req: NextRequest): string {
  return req.headers.get("user-agent")?.slice(0, 512) ?? "unknown";
}

export function enforceApiSecurity(
  req: NextRequest,
  options?: { rateLimitKey?: string; maxRequests?: number; windowMs?: number; skipCsrf?: boolean }
): NextResponse | null {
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
  const rl = checkRateLimit(key, options?.maxRequests ?? 60, options?.windowMs ?? 60_000);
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
