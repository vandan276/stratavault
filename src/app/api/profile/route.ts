import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { withUserContext } from "@/lib/db/pool";
import { enforceApiSecurity, handleApiError } from "@/lib/security/http";

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phoneNumber: z.string().trim().min(6).max(30).optional(),
  notificationPreferences: z
    .object({
      email_security: z.boolean(),
      email_deposits: z.boolean(),
      email_withdrawals: z.boolean(),
      email_distributions: z.boolean(),
      in_app_all: z.boolean(),
    })
    .optional(),
});

export async function PATCH(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, { rateLimitKey: "profile:update", maxRequests: 20 });
  if (blocked) return blocked;

  try {
    const session = await requireSession();
    const body = await req.json();
    const parsed = updateProfileSchema.parse(body);

    await withUserContext(session.userId, session.primaryRole, async (client) => {
      if (parsed.fullName) {
        await client.query(
          `UPDATE public.user_profiles SET full_name = $1 WHERE user_id = $2`,
          [parsed.fullName, session.userId]
        );
      }
      if (parsed.phoneNumber) {
        await client.query(
          `UPDATE public.user_profiles SET phone_number = $1 WHERE user_id = $2`,
          [parsed.phoneNumber, session.userId]
        );
      }
      if (parsed.notificationPreferences) {
        await client.query(
          `UPDATE public.user_profiles SET notification_preferences = $1::jsonb WHERE user_id = $2`,
          [JSON.stringify(parsed.notificationPreferences), session.userId]
        );
      }
    });

    return NextResponse.json({ updated: true });
  } catch (err) {
    return handleApiError(err);
  }
}
