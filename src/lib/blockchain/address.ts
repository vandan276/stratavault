import crypto from "node:crypto";
import { getAddress, HDNodeWallet, isAddress, keccak256, SigningKey } from "ethers";

const BASE58_ALPHABET =
  "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_MAP = new Map<string, number>(
  BASE58_ALPHABET.split("").map((ch, i) => [ch, i])
);

function doubleSha256(buf: Buffer): Buffer {
  const first = crypto.createHash("sha256").update(buf).digest();
  return crypto.createHash("sha256").update(first).digest();
}

export function decodeBase58Check(address: string): Buffer | null {
  if (!address || typeof address !== "string") return null;
  let num = BigInt(0);
  for (const ch of address) {
    const val = BASE58_MAP.get(ch);
    if (val === undefined) return null;
    num = num * BigInt(58) + BigInt(val);
  }

  const bytes: number[] = [];
  while (num > BigInt(0)) {
    bytes.unshift(Number(num % BigInt(256)));
    num = num / BigInt(256);
  }
  for (const ch of address) {
    if (ch === "1") bytes.unshift(0);
    else break;
  }

  const buf = Buffer.from(bytes);
  if (buf.length < 5) return null;
  const payload = buf.subarray(0, buf.length - 4);
  const checksum = buf.subarray(buf.length - 4);
  const expected = doubleSha256(payload).subarray(0, 4);
  if (!checksum.equals(expected)) return null;
  return payload;
}

export function encodeBase58Check(payload: Buffer): string {
  const checksum = doubleSha256(payload).subarray(0, 4);
  const full = Buffer.concat([payload, checksum]);

  let num = BigInt("0x" + full.toString("hex"));
  let out = "";
  while (num > BigInt(0)) {
    const mod = Number(num % BigInt(58));
    out = BASE58_ALPHABET[mod]! + out;
    num = num / BigInt(58);
  }
  for (const byte of full) {
    if (byte === 0) out = "1" + out;
    else break;
  }
  return out;
}

export function isValidBep20Address(address: string): boolean {
  return isAddress(address.trim());
}

export function normalizeBep20Address(address: string): string {
  return getAddress(address.trim());
}

/**
 * Validates a TRON Base58Check address (`T...`, 21-byte payload starting with 0x41).
 */
export function isValidTrc20Address(address: string): boolean {
  const trimmed = address.trim();
  if (!trimmed.startsWith("T") || trimmed.length !== 34) return false;
  const payload = decodeBase58Check(trimmed);
  if (!payload || payload.length !== 21) return false;
  return payload[0] === 0x41;
}

/**
 * Converts a 20-byte EVM hex address (`0x...` or 40 hex chars) or 21-byte Tron `41...` hex
 * into a canonical Base58Check TRON address (`T...`).
 */
export function tronHexToBase58(hexAddr: string): string {
  const clean = hexAddr.replace(/^0x/i, "").toLowerCase();
  const payloadHex =
    clean.length === 40
      ? `41${clean}`
      : clean.length === 42 && clean.startsWith("41")
      ? clean
      : null;
  if (!payloadHex) {
    throw new Error(`Invalid Tron hex address: ${hexAddr}`);
  }
  return encodeBase58Check(Buffer.from(payloadHex, "hex"));
}

export function isValidNetworkAddress(
  network: "BEP20" | "TRC20",
  address: string
): boolean {
  return network === "BEP20"
    ? isValidBep20Address(address)
    : isValidTrc20Address(address);
}

export function detectTxHashNetworkHint(txHash: string): "BEP20" | "TRC20" | "UNKNOWN" {
  const trimmed = txHash.trim();
  if (/^0x[0-9a-fA-F]{64}$/.test(trimmed)) return "BEP20";
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) return "TRC20";
  return "UNKNOWN";
}

export function isValidExtendedPublicKey(xpub: string): boolean {
  const trimmed = xpub.trim();
  if (!trimmed || /^(xprv|tprv|yprv|zprv)/i.test(trimmed)) {
    return false;
  }
  if (!/^(xpub|tpub)/.test(trimmed)) {
    return false;
  }
  try {
    HDNodeWallet.fromExtendedKey(trimmed);
    return true;
  } catch {
    return false;
  }
}

/**
 * Derives a unique non-custodial deposit address strictly from a BIP-32 extended PUBLIC key (xpub/tpub).
 * Private keys never touch application memory or storage.
 */
export function deriveHdDepositAddress(
  xpub: string,
  network: "BEP20" | "TRC20",
  index: number
): { address: string; publicKeyHex: string; derivationPath: string } {
  if (!isValidExtendedPublicKey(xpub)) {
    throw new Error("Invalid extended public key (xpub/tpub required; private keys prohibited).");
  }
  if (!Number.isInteger(index) || index < 0) {
    throw new Error(`Invalid derivation index: ${index}`);
  }

  const root = HDNodeWallet.fromExtendedKey(xpub.trim());
  const child = root.derivePath(`0/${index}`);
  const derivationPath = `m/0/${index}`;

  if (network === "BEP20") {
    return {
      address: normalizeBep20Address(child.address),
      publicKeyHex: child.publicKey,
      derivationPath,
    };
  }

  // TRC20: uncompressed secp256k1 pubkey -> last 20 bytes of keccak256(pubkey[1..]) -> 0x41 + Base58Check
  const uncompressed = SigningKey.computePublicKey(child.publicKey, false);
  const pubBytesHex = uncompressed.replace(/^0x04/, "");
  const hash = keccak256("0x" + pubBytesHex);
  const evm20Hex = hash.slice(-40);
  return {
    address: tronHexToBase58(evm20Hex),
    publicKeyHex: child.publicKey,
    derivationPath,
  };
}

export function getExplorerTxUrl(
  network: "BEP20" | "TRC20",
  txHash: string,
  explorerBaseUrl?: string,
  isTestnet = false
): string {
  const base =
    explorerBaseUrl?.trim() ||
    (network === "BEP20"
      ? isTestnet
        ? "https://testnet.bscscan.com/tx/"
        : "https://bscscan.com/tx/"
      : isTestnet
      ? "https://nile.tronscan.org/#/transaction/"
      : "https://tronscan.org/#/transaction/");
  return `${base.replace(/\/+$/, "")}/${encodeURIComponent(txHash)}`;
}

export function getExplorerAddressUrl(
  network: "BEP20" | "TRC20",
  address: string,
  explorerBaseUrl?: string,
  isTestnet = false
): string {
  const base =
    explorerBaseUrl?.trim() ||
    (network === "BEP20"
      ? isTestnet
        ? "https://testnet.bscscan.com/address/"
        : "https://bscscan.com/address/"
      : isTestnet
      ? "https://nile.tronscan.org/#/address/"
      : "https://tronscan.org/#/address/");
  return `${base.replace(/\/+$/, "")}/${encodeURIComponent(address)}`;
}
