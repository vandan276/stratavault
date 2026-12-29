import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withSystemContext } from "@/lib/db/pool";
import { recordAuditLog } from "@/lib/audit/logger";
import {
  enforceApiSecurity,
  getClientIp,
  getUserAgent,
  handleApiError,
} from "@/lib/security/http";

const contactSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254),
  topic: z.enum(["general", "compliance_kyc", "deposits_withdrawals", "institutional", "security"]),
  message: z.string().trim().min(15).max(3000),
});

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, {
    rateLimitKey: "public:contact",
    maxRequests: 10,
    windowMs: 60_000,
  });
  if (blocked) return blocked;

  try {
    const body = await req.json();
    const parsed = contactSchema.parse(body);

    await withSystemContext(async (client) => {
      await recordAuditLog(client, {
        actorRole: "anon",
        eventType: "public.contact_inquiry_submitted",
        resourceType: "contact_inquiry",
        details: {
          fullName: parsed.fullName,
          email: parsed.email,
          topic: parsed.topic,
          messagePreview: parsed.message.slice(0, 500),
        },
        ipAddress: getClientIp(req),
        userAgent: getUserAgent(req),
      });
    });

    return NextResponse.json({
      submitted: true,
      message: "Your inquiry has been logged for our support and compliance team.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
