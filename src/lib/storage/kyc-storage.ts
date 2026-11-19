import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { getEnv, isSupabaseConfigured } from "@/lib/env";
import { getSupabaseServiceClient } from "@/lib/db/supabase";
import { decryptBuffer, encryptBuffer } from "@/lib/auth/crypto";
import { AppError } from "@/lib/security/http";

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);
const MAX_KYC_BYTES = 8 * 1024 * 1024; // 8 MiB

function sanitizeSegment(segment: string): string {
  return segment.replace(/[^a-zA-Z0-9_-]/g, "");
}

export async function storeKycDocument(
  userId: string,
  docKind: "front" | "back" | "selfie" | "proof_of_address",
  file: { name: string; type: string; buffer: Buffer }
): Promise<string> {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new AppError(
      "Unsupported document type. Allowed: JPEG, PNG, WebP, PDF.",
      400,
      "INVALID_FILE_TYPE"
    );
  }
  if (file.buffer.length === 0 || file.buffer.length > MAX_KYC_BYTES) {
    throw new AppError(
      "Document file size must be between 1 byte and 8 MB.",
      400,
      "INVALID_FILE_SIZE"
    );
  }

  const ext =
    file.type === "application/pdf"
      ? "pdf"
      : file.type === "image/png"
      ? "png"
      : file.type === "image/webp"
      ? "webp"
      : "jpg";

  const safeUser = sanitizeSegment(userId);
  const fileKey = `kyc/${safeUser}/${docKind}_${crypto.randomUUID()}.${ext}`;
  const env = getEnv();

  if (env.STORAGE_PROVIDER === "supabase" && isSupabaseConfigured()) {
    const supabase = getSupabaseServiceClient();
    if (!supabase) {
      throw new AppError("Supabase storage client unavailable.", 500, "STORAGE_CONFIG_ERROR");
    }
    const encrypted = encryptBuffer(file.buffer);
    const { error } = await supabase.storage
      .from("kyc-documents")
      .upload(`${fileKey}.enc`, encrypted, {
        contentType: "application/octet-stream",
        upsert: false,
      });
    if (error) {
      throw new AppError(`Supabase upload failed: ${error.message}`, 500, "STORAGE_UPLOAD_ERROR");
    }
    return `supabase://kyc-documents/${fileKey}.enc`;
  }

  // Local encrypted private storage (outside public web root)
  const baseDir = path.resolve(/*turbopackIgnore: true*/ process.cwd(), env.LOCAL_STORAGE_DIR);
  const targetPath = path.resolve(/*turbopackIgnore: true*/ baseDir, `${fileKey}.enc`);
  if (!targetPath.startsWith(baseDir + path.sep)) {
    throw new AppError("Invalid storage path.", 400, "INVALID_PATH");
  }
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const encrypted = encryptBuffer(file.buffer);
  fs.writeFileSync(targetPath, encrypted, { mode: 0o600 });
  return `local://${fileKey}.enc`;
}

export async function readKycDocument(storedPath: string): Promise<{
  buffer: Buffer;
  contentType: string;
}> {
  const env = getEnv();
  const contentType = storedPath.includes(".pdf")
    ? "application/pdf"
    : storedPath.includes(".png")
    ? "image/png"
    : storedPath.includes(".webp")
    ? "image/webp"
    : "image/jpeg";

  if (storedPath.startsWith("supabase://kyc-documents/")) {
    const supabase = getSupabaseServiceClient();
    if (!supabase) {
      throw new AppError("Supabase storage not configured.", 500, "STORAGE_CONFIG_ERROR");
    }
    const objectKey = storedPath.replace("supabase://kyc-documents/", "");
    const { data, error } = await supabase.storage
      .from("kyc-documents")
      .download(objectKey);
    if (error || !data) {
      throw new AppError("Document not found in Supabase Storage.", 404, "DOCUMENT_NOT_FOUND");
    }
    const raw = Buffer.from(await data.arrayBuffer());
    return { buffer: decryptBuffer(raw), contentType };
  }

  if (storedPath.startsWith("local://")) {
    const rel = storedPath.replace("local://", "");
    const baseDir = path.resolve(/*turbopackIgnore: true*/ process.cwd(), env.LOCAL_STORAGE_DIR);
    const fullPath = path.resolve(/*turbopackIgnore: true*/ baseDir, rel);
    if (!fullPath.startsWith(baseDir + path.sep) || !fs.existsSync(fullPath)) {
      throw new AppError("Document not found.", 404, "DOCUMENT_NOT_FOUND");
    }
    const encrypted = fs.readFileSync(fullPath);
    return { buffer: decryptBuffer(encrypted), contentType };
  }

  throw new AppError("Unsupported document reference.", 400, "INVALID_STORAGE_URI");
}
