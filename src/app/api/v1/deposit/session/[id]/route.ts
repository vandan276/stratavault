import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { handleApiError } from "@/lib/security/http";
import { getUserDepositSession } from "@/lib/bep20-gateway/sessions";
import { scanActiveBep20Sessions } from "@/lib/bep20-gateway/listener";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession();
    const { id } = await context.params;
    const scan = req.nextUrl.searchParams.get("scan") === "1";

    // Validate ownership before triggering an optional live on-chain check
    let depositSession = await getUserDepositSession(session.userId, id, true);

    if (scan && (depositSession.status === "AWAITING_PAYMENT" || depositSession.status === "DETECTED")) {
      await scanActiveBep20Sessions(id);
      depositSession = await getUserDepositSession(session.userId, id, true);
    }

    return NextResponse.json({ session: depositSession });
  } catch (err) {
    return handleApiError(err);
  }
}
