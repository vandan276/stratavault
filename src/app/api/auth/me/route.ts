import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth/session";
import { withUserContext } from "@/lib/db/pool";
import { getEnv } from "@/lib/env";

export async function GET() {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json({ authenticated: false, user: null }, { status: 401 });
  }

  const profileData = await withUserContext(
    session.userId,
    session.primaryRole,
    async (client) => {
      const refRes = await client.query<{ code: string }>(
        `SELECT code FROM public.referral_codes WHERE user_id = $1`,
        [session.userId]
      );
      const profRes = await client.query<{
        phone_number: string;
        notification_preferences: Record<string, boolean>;
        withdrawal_cooling_off_until: string | null;
      }>(
        `SELECT phone_number, notification_preferences, withdrawal_cooling_off_until
         FROM public.user_profiles WHERE user_id = $1`,
        [session.userId]
      );
      return {
        referralCode: refRes.rows[0]?.code ?? null,
        phoneNumber: profRes.rows[0]?.phone_number ?? null,
        notificationPreferences: profRes.rows[0]?.notification_preferences ?? {},
        withdrawalCoolingOffUntil: profRes.rows[0]?.withdrawal_cooling_off_until ?? null,
      };
    }
  );

  const env = getEnv();
  return NextResponse.json({
    authenticated: true,
    user: {
      userId: session.userId,
      email: session.email,
      fullName: session.fullName,
      status: session.status,
      emailVerified: session.emailVerified,
      mfaEnabled: session.mfaEnabled,
      kycStatus: session.kycStatus,
      countryCode: session.countryCode,
      jurisdictionStatus: session.jurisdictionStatus,
      roles: session.roles,
      primaryRole: session.primaryRole,
      referralCode: profileData.referralCode,
      referralUrl: profileData.referralCode
        ? `${env.NEXT_PUBLIC_APP_URL}/register?ref=${profileData.referralCode}`
        : null,
      phoneNumber: profileData.phoneNumber,
      notificationPreferences: profileData.notificationPreferences,
      withdrawalCoolingOffUntil: profileData.withdrawalCoolingOffUntil,
    },
  });
}
