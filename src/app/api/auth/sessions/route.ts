import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { revokeSessionById } from "@/lib/auth/service";
import { withUserContext } from "@/lib/db/pool";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

export async function GET() {
  try {
    const session = await requireSession();
    const data = await withUserContext(session.userId, session.primaryRole, async (client) => {
      const sessionsRes = await client.query<{
        id: string;
        device_label: string;
        ip_address: string | null;
        country_code: string | null;
        mfa_verified: boolean;
        is_active: boolean;
        last_active_at: string;
        expires_at: string;
        created_at: string;
      }>(
        `SELECT id, device_label, host(ip_address) AS ip_address, country_code,
                mfa_verified, is_active, last_active_at, expires_at, created_at
         FROM public.user_sessions
         WHERE user_id = $1
         ORDER BY last_active_at DESC
         LIMIT 25`,
        [session.userId]
      );

      const loginHistoryRes = await client.query<{
        id: string;
        success: boolean;
        failure_reason: string | null;
        ip_address: string | null;
        user_agent: string | null;
        country_code: string | null;
        created_at: string;
      }>(
        `SELECT id, success, failure_reason, host(ip_address) AS ip_address,
                user_agent, country_code, created_at
         FROM public.login_history
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 25`,
        [session.userId]
      );

      return {
        currentSessionId: session.sessionId,
        sessions: sessionsRes.rows,
        loginHistory: loginHistoryRes.rows,
      };
    });

    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

const revokeSchema = z.object({ sessionId: z.string().uuid() });

export async function DELETE(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, { rateLimitKey: "auth:sessions:revoke", maxRequests: 20 });
  if (blocked) return blocked;

  try {
    const session = await requireSession();
    const body = await req.json();
    const { sessionId } = revokeSchema.parse(body);
    await revokeSessionById(session.userId, sessionId);
    return NextResponse.json({ revoked: true, sessionId });
  } catch (err) {
    return handleApiError(err);
  }
}
