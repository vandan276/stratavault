import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { withUserContext } from "@/lib/db/pool";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

export async function GET() {
  try {
    const session = await requireSession();
    const data = await withUserContext(session.userId, session.primaryRole, async (client) => {
      const res = await client.query<{
        id: string;
        category: string;
        title: string;
        message: string;
        is_read: boolean;
        read_at: string | null;
        created_at: string;
      }>(
        `SELECT id, category, title, message, is_read, read_at::text, created_at::text
         FROM public.notifications
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 60`,
        [session.userId]
      );
      return {
        notifications: res.rows,
        unreadCount: res.rows.filter((n) => !n.is_read).length,
      };
    });
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

const markReadSchema = z.object({
  notificationId: z.string().uuid().optional(),
  markAll: z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, { rateLimitKey: "notifications:patch", maxRequests: 40 });
  if (blocked) return blocked;

  try {
    const session = await requireSession();
    const body = await req.json();
    const parsed = markReadSchema.parse(body);

    await withUserContext(session.userId, session.primaryRole, async (client) => {
      if (parsed.markAll) {
        await client.query(
          `UPDATE public.notifications
           SET is_read = TRUE, read_at = NOW()
           WHERE user_id = $1 AND is_read = FALSE`,
          [session.userId]
        );
      } else if (parsed.notificationId) {
        await client.query(
          `UPDATE public.notifications
           SET is_read = TRUE, read_at = NOW()
           WHERE id = $1 AND user_id = $2`,
          [parsed.notificationId, session.userId]
        );
      }
    });

    return NextResponse.json({ updated: true });
  } catch (err) {
    return handleApiError(err);
  }
}
