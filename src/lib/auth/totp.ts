import * as OTPAuth from "otpauth";
import QRCode from "qrcode";
import crypto from "node:crypto";
import { getEnv } from "@/lib/env";
import { sha256Hex } from "@/lib/auth/crypto";

export interface TotpEnrollment {
  secretBase32: string;
  otpauthUri: string;
  qrCodeDataUrl: string;
  backupCodes: string[];
  backupCodeHashes: string[];
}

export async function generateTotpEnrollment(email: string): Promise<TotpEnrollment> {
  const env = getEnv();
  const secret = new OTPAuth.Secret({ size: 20 });
  const totp = new OTPAuth.TOTP({
    issuer: env.MFA_ISSUER,
    label: email,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret,
  });

  const otpauthUri = totp.toString();
  const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri, {
    width: 220,
    margin: 2,
    color: {
      dark: "#060B18",
      light: "#FFFFFF",
    },
  });

  const backupCodes: string[] = [];
  const backupCodeHashes: string[] = [];
  for (let i = 0; i < 8; i++) {
    const code = `${crypto.randomBytes(2).toString("hex").toUpperCase()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    backupCodes.push(code);
    backupCodeHashes.push(sha256Hex(code));
  }

  return {
    secretBase32: secret.base32,
    otpauthUri,
    qrCodeDataUrl,
    backupCodes,
    backupCodeHashes,
  };
}

export function verifyTotpCode(secretBase32: string, token: string): boolean {
  const sanitized = token.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(sanitized)) {
    return false;
  }
  const env = getEnv();
  const totp = new OTPAuth.TOTP({
    issuer: env.MFA_ISSUER,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  });
  const delta = totp.validate({ token: sanitized, window: 1 });
  return delta !== null;
}
