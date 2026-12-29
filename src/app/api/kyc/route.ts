import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { withUserContext } from "@/lib/db/pool";
import { submitKycVerification } from "@/lib/compliance/service";
import { enforceApiSecurity, handleApiError, AppError } from "@/lib/security/http";

export async function GET() {
  try {
    const session = await requireSession();
    const data = await withUserContext(session.userId, session.primaryRole, async (client) => {
      const res = await client.query<{
        id: string;
        submission_number: number;
        document_type: string;
        document_country: string;
        document_number_last4: string;
        sanctions_screening_status: string;
        status: string;
        rejection_reason: string | null;
        reviewed_at: string | null;
        created_at: string;
      }>(
        `SELECT id, submission_number, document_type, document_country,
                document_number_last4, sanctions_screening_status, status,
                rejection_reason, reviewed_at::text, created_at::text
         FROM public.user_kyc
         WHERE user_id = $1
         ORDER BY created_at DESC`,
        [session.userId]
      );
      return { kycStatus: session.kycStatus, submissions: res.rows };
    });
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

const kycMetaSchema = z.object({
  documentType: z.enum(["passport", "national_id", "drivers_license", "residence_permit"]),
  documentCountry: z.string().trim().length(2),
  documentNumber: z.string().trim().min(4).max(50),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  residentialAddress: z.string().trim().min(8).max(300),
});

async function readFormFile(entry: FormDataEntryValue | null) {
  if (!entry || !(entry instanceof File)) return null;
  const arr = await entry.arrayBuffer();
  return {
    name: entry.name,
    type: entry.type,
    buffer: Buffer.from(arr),
  };
}

export async function POST(req: NextRequest) {
  const blocked = await enforceApiSecurity(req, { rateLimitKey: "kyc:submit", maxRequests: 10 });
  if (blocked) return blocked;

  try {
    const session = await requireSession();
    const form = await req.formData();

    const meta = kycMetaSchema.parse({
      documentType: form.get("documentType"),
      documentCountry: form.get("documentCountry"),
      documentNumber: form.get("documentNumber"),
      dateOfBirth: form.get("dateOfBirth"),
      residentialAddress: form.get("residentialAddress"),
    });

    const frontFile = await readFormFile(form.get("frontDocument"));
    const selfieFile = await readFormFile(form.get("selfieDocument"));
    const backFile = await readFormFile(form.get("backDocument"));
    const poaFile = await readFormFile(form.get("proofOfAddress"));

    if (!frontFile || !selfieFile) {
      throw new AppError(
        "Front identity document and selfie verification image are required.",
        400,
        "KYC_FILES_REQUIRED"
      );
    }

    const result = await submitKycVerification({
      userId: session.userId,
      ...meta,
      frontFile,
      selfieFile,
      backFile,
      proofOfAddressFile: poaFile,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
