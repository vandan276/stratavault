import QRCode from "qrcode";

/**
 * Generates a crisp high-contrast PNG Data URL QR code for a blockchain deposit address.
 */
export async function generateDepositQrDataUrl(address: string): Promise<string> {
  return QRCode.toDataURL(address.trim(), {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 220,
    color: {
      dark: "#0f172a",
      light: "#ffffff",
    },
  });
}
