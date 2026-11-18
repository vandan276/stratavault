import { withSystemContext } from "@/lib/db/pool";
import { encryptSensitive } from "@/lib/auth/crypto";
import { storeKycDocument } from "@/lib/storage/kyc-storage";
import { recordAdminAction, recordAuditLog } from "@/lib/audit/logger";
import { dispatchNotification } from "@/lib/notifications/service";
import { AppError } from "@/lib/security/http";

export async function submitKycVerification(input: {
  userId: string;
  documentType: "passport" | "national_id" | "drivers_license" | "residence_permit";
  documentCountry: string;
  documentNumber: string;
  dateOfBirth: string;
  residentialAddress: string;
  frontFile: { name: string; type: string; buffer: Buffer };
  backFile?: { name: string; type: string; buffer: Buffer } | null;
  selfieFile: { name: string; type: string; buffer: Buffer };
  proofOfAddressFile?: { name: string; type: string; buffer: Buffer } | null;
}) {
  const frontPath = await storeKycDocument(input.userId, "front", input.frontFile);
  const backPath = input.backFile
    ? await storeKycDocument(input.userId, "back", input.backFile)
    : null;
  const selfiePath = await storeKycDocument(input.userId, "selfie", input.selfieFile);
  const poaPath = input.proofOfAddressFile
    ? await storeKycDocument(input.userId, "proof_of_address", input.proofOfAddressFile)
    : null;

  const docNumClean = input.documentNumber.trim();
  const docLast4 = docNumClean.slice(-4);
  const docEncrypted = encryptSensitive(docNumClean);
  const addrEncrypted = encryptSensitive(input.residentialAddress.trim());
  const docCountry = input.documentCountry.trim().toUpperCase();

  return withSystemContext(async (client) => {
    const countRes = await client.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM public.user_kyc WHERE user_id = $1`,
      [input.userId]
    );
    const submissionNumber = Number(countRes.rows[0]?.cnt ?? "0") + 1;

    // Check restricted jurisdiction on issuing document country
    const settingRes = await client.query<{
      setting_value: { restrictedCountries?: string[] };
    }>(`SELECT setting_value FROM public.platform_settings WHERE setting_key = 'compliance.jurisdictions'`);
    const restricted = settingRes.rows[0]?.setting_value?.restrictedCountries ?? [
      "KP", "IR", "SY", "CU", "RU",
    ];
    const sanctionsStatus = restricted.includes(docCountry) ? "match_review" : "clear";

    const ins = await client.query<{ id: string }>(
      `INSERT INTO public.user_kyc (
        user_id, submission_number, document_type, document_country,
        document_number_encrypted, document_number_last4, date_of_birth,
        residential_address_encrypted, front_document_path, back_document_path,
        selfie_document_path, proof_of_address_path, sanctions_screening_status, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8, $9, $10, $11, $12, $13, 'pending')
      RETURNING id`,
      [
        input.userId,
        submissionNumber,
        input.documentType,
        docCountry,
        docEncrypted,
        docLast4,
        input.dateOfBirth,
        addrEncrypted,
        frontPath,
        backPath,
        selfiePath,
        poaPath,
        sanctionsStatus,
      ]
    );

    await client.query(
      `UPDATE public.user_profiles SET kyc_status = 'pending' WHERE user_id = $1`,
      [input.userId]
    );

    if (sanctionsStatus === "match_review") {
      await client.query(
        `INSERT INTO public.compliance_alerts (
          user_id, alert_type, severity, title, description, related_resource_type, related_resource_id
        ) VALUES ($1, 'restricted_jurisdiction', 'high', 'KYC Document from Restricted Jurisdiction', $2, 'user_kyc', $3)`,
        [input.userId, `KYC document country ${docCountry} matches restricted list.`, ins.rows[0]!.id]
      );
    }

    await dispatchNotification(client, {
      userId: input.userId,
      templateCode: "kyc_status_updated",
      category: "kyc",
      variables: { status: "pending" },
      fallbackTitle: "KYC Submission Received",
      fallbackMessage: "Your encrypted identity documents have been received for Compliance Officer review.",
    });

    await recordAuditLog(client, {
      actorUserId: input.userId,
      actorRole: "user",
      eventType: "kyc.submitted",
      resourceType: "user_kyc",
      resourceId: ins.rows[0]!.id,
      details: { documentType: input.documentType, documentCountry: docCountry },
    });

    return { kycId: ins.rows[0]!.id, status: "pending", sanctionsStatus };
  });
}

export async function adminReviewKycSubmission(input: {
  kycId: string;
  adminUserId: string;
  decision: "approved" | "rejected";
  reason?: string;
}) {
  return withSystemContext(async (client) => {
    const res = await client.query<{ id: string; user_id: string; status: string }>(
      `SELECT id, user_id, status FROM public.user_kyc WHERE id = $1 FOR UPDATE`,
      [input.kycId]
    );
    const kyc = res.rows[0];
    if (!kyc) throw new AppError("KYC submission not found.", 404, "KYC_NOT_FOUND");
    if (kyc.status === "approved" || kyc.status === "rejected") {
      throw new AppError("KYC submission has already been finalized.", 400, "INVALID_STATE");
    }

    if (input.decision === "rejected" && (!input.reason || input.reason.trim().length < 3)) {
      throw new AppError("A rejection reason is required.", 400, "REASON_REQUIRED");
    }

    await client.query(
      `UPDATE public.user_kyc
       SET status = $1,
           rejection_reason = $2,
           reviewed_by = $3,
           reviewed_at = NOW(),
           sanctions_screening_status = CASE WHEN $1 = 'approved' THEN 'clear' ELSE sanctions_screening_status END
       WHERE id = $4`,
      [input.decision, input.reason ?? null, input.adminUserId, kyc.id]
    );

    const profileStatus = input.decision === "approved" ? "verified" : "rejected";
    await client.query(
      `UPDATE public.user_profiles SET kyc_status = $1 WHERE user_id = $2`,
      [profileStatus, kyc.user_id]
    );

    await dispatchNotification(client, {
      userId: kyc.user_id,
      templateCode: "kyc_status_updated",
      category: "kyc",
      variables: { status: profileStatus },
      fallbackTitle: `KYC Verification ${input.decision === "approved" ? "Approved" : "Rejected"}`,
      fallbackMessage:
        input.decision === "approved"
          ? "Your identity verification has been approved."
          : `Your KYC submission was rejected: ${input.reason}`,
    });

    await recordAdminAction(client, {
      adminUserId: input.adminUserId,
      actionType: `kyc_${input.decision}`,
      targetType: "user_kyc",
      targetId: kyc.id,
      reason: input.reason ?? null,
    });

    return { kycId: kyc.id, userId: kyc.user_id, status: input.decision };
  });
}

export async function adminToggleUserStatus(input: {
  targetUserId: string;
  adminUserId: string;
  nextStatus: "active" | "suspended";
  reason: string;
}) {
  if (input.targetUserId === input.adminUserId) {
    throw new AppError("Administrators cannot suspend their own account.", 400, "SELF_ACTION_BLOCKED");
  }

  return withSystemContext(async (client) => {
    const userRes = await client.query<{ status: string }>(
      `SELECT status FROM public.users WHERE id = $1 FOR UPDATE`,
      [input.targetUserId]
    );
    const prev = userRes.rows[0];
    if (!prev) throw new AppError("Target user not found.", 404, "USER_NOT_FOUND");

    await client.query(
      `UPDATE public.users
       SET status = $1,
           lock_reason = CASE WHEN $1 = 'suspended' THEN $2 ELSE NULL END,
           locked_until = NULL
       WHERE id = $3`,
      [input.nextStatus, input.reason, input.targetUserId]
    );

    if (input.nextStatus === "suspended") {
      await client.query(
        `UPDATE public.user_sessions
         SET is_active = FALSE, revoked_at = NOW(), revoke_reason = 'admin_suspended'
         WHERE user_id = $1 AND is_active = TRUE`,
        [input.targetUserId]
      );
    }

    await recordAdminAction(client, {
      adminUserId: input.adminUserId,
      actionType: input.nextStatus === "suspended" ? "user_suspended" : "user_reactivated",
      targetType: "user",
      targetId: input.targetUserId,
      reason: input.reason,
      previousState: { status: prev.status },
      newState: { status: input.nextStatus },
    });

    return { userId: input.targetUserId, status: input.nextStatus };
  });
}
