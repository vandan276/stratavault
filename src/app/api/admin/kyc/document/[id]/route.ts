import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth/session";
import { withSystemContext } from "@/lib/db/pool";
import { readKycDocument } from "@/lib/storage/kyc-storage";
import { recordAuditLog } from "@/lib/audit/logger";
import { AppError, handleApiError } from "@/lib/security/http";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requirePermission("kyc.review");
    const { id } = await context.params;
    const kind = req.nextUrl.searchParams.get("kind") ?? "front";

    const docPath = await withSystemContext(async (client) => {
      const res = await client.query<{
        front_document_path: string;
        back_document_path: string | null;
        selfie_document_path: string;
        proof_of_address_path: string | null;
      }>(
        `SELECT front_document_path, back_document_path,
                selfie_document_path, proof_of_address_path
         FROM public.user_kyc WHERE id = $1`,
        [id]
      );
      const row = res.rows[0];
      if (!row) throw new AppError("KYC record not found.", 404, "KYC_NOT_FOUND");

      await recordAuditLog(client, {
        actorUserId: session.userId,
        actorRole: session.primaryRole,
        eventType: "admin.kyc_document_viewed",
        resourceType: "user_kyc",
        resourceId: id,
        details: { kind },
      });

      if (kind === "back") return row.back_document_path;
      if (kind === "selfie") return row.selfie_document_path;
      if (kind === "proof_of_address") return row.proof_of_address_path;
      return row.front_document_path;
    });

    if (!docPath) {
      throw new AppError("Requested document file not attached.", 404, "DOCUMENT_NOT_FOUND");
    }

    const { buffer, contentType } = await readKycDocument(docPath);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
