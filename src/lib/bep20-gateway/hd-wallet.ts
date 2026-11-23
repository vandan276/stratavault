import { ethers, HDNodeWallet, Mnemonic } from "ethers";
import { getEnv } from "@/lib/env";
import { AppError } from "@/lib/security/http";
import { getMasterSweepWalletAddress } from "@/lib/bep20-gateway/config";

export const BIP44_ETH_BSC_BASE_PATH = "m/44'/60'/0'/0";
export const BIP44_WITHDRAWAL_RELAY_BASE_PATH = "m/44'/60'/0'/1";

export interface DerivedDepositChild {
  addressIndex: number;
  derivationPath: string;
  depositAddress: string;
  canAutoSweep: boolean;
}

export interface DerivedWithdrawalRelayChild {
  addressIndex: number;
  derivationPath: string;
  relayAddress: string;
}

export function buildBip44Path(index: number): string {
  if (!Number.isInteger(index) || index < 0) {
    throw new AppError(`Invalid BIP-44 address index: ${index}`, 400, "INVALID_HD_INDEX");
  }
  return `${BIP44_ETH_BSC_BASE_PATH}/${index}`;
}

export function buildWithdrawalRelayBip44Path(index: number): string {
  if (!Number.isInteger(index) || index < 0) {
    throw new AppError(`Invalid BIP-44 withdrawal relay index: ${index}`, 400, "INVALID_HD_INDEX");
  }
  return `${BIP44_WITHDRAWAL_RELAY_BASE_PATH}/${index}`;
}

/**
 * Parses either a 64-hex private key (`0x...`) OR a 12/24-word BIP-39 mnemonic phrase
 * into an ethers Wallet/HDNodeWallet without leaking key material in errors.
 */
function parseFlexibleWalletSigner(
  rawSecret: string,
  envVarName: string,
  provider?: ethers.Provider
): ethers.Wallet | HDNodeWallet {
  const cleaned = rawSecret.trim().replace(/^["']|["']$/g, "");
  const normalizedWords = cleaned.replace(/\s+/g, " ");

  if (normalizedWords.includes(" ")) {
    if (!Mnemonic.isValidMnemonic(normalizedWords)) {
      throw new AppError(
        `${envVarName} appears to be a mnemonic phrase but failed BIP-39 checksum validation.`,
        500,
        "INVALID_WALLET_KEY"
      );
    }
    const wallet = HDNodeWallet.fromPhrase(
      normalizedWords,
      undefined,
      `${BIP44_ETH_BSC_BASE_PATH}/0`
    );
    return provider ? wallet.connect(provider) : wallet;
  }

  const hexKey = cleaned.startsWith("0x") || cleaned.startsWith("0X") ? cleaned : `0x${cleaned}`;
  if (!/^0x[0-9a-fA-F]{64}$/.test(hexKey)) {
    throw new AppError(
      `Invalid ${envVarName} format. Provide a 64-character hex private key or a valid 12/24-word BIP-39 phrase.`,
      500,
      "INVALID_WALLET_KEY"
    );
  }

  try {
    return provider ? new ethers.Wallet(hexKey, provider) : new ethers.Wallet(hexKey);
  } catch {
    throw new AppError(
      `Unable to initialize wallet signer from ${envVarName}.`,
      500,
      "INVALID_WALLET_KEY"
    );
  }
}

/**
 * Derives ONLY the public checksummed BEP-20 address for BIP-44 path `m/44'/60'/0'/0/{index}`.
 * Prefers `HD_WALLET_MNEMONIC` (enables instant auto-sweep); falls back to `HD_XPUB_BEP20` (watch-only).
 */
export function deriveBep20SessionAddress(addressIndex: number): DerivedDepositChild {
  const env = getEnv();
  const derivationPath = buildBip44Path(addressIndex);
  const phrase = env.HD_WALLET_MNEMONIC?.trim();

  if (phrase) {
    if (!Mnemonic.isValidMnemonic(phrase)) {
      throw new AppError(
        "Configured HD_WALLET_MNEMONIC is not a valid BIP-39 mnemonic phrase.",
        500,
        "INVALID_HD_MNEMONIC"
      );
    }
    const child = HDNodeWallet.fromPhrase(phrase, undefined, derivationPath);
    return {
      addressIndex,
      derivationPath,
      depositAddress: ethers.getAddress(child.address),
      canAutoSweep: true,
    };
  }

  const xpub = env.HD_XPUB_BEP20?.trim();
  if (xpub && /^(xpub|tpub)/.test(xpub)) {
    const root = HDNodeWallet.fromExtendedKey(xpub);
    const child = root.derivePath(`0/${addressIndex}`);
    return {
      addressIndex,
      derivationPath,
      depositAddress: ethers.getAddress(child.address),
      canAutoSweep: false,
    };
  }

  throw new AppError(
    "HD deposit wallet is not configured. Set HD_WALLET_MNEMONIC (or HD_XPUB_BEP20) in environment variables.",
    503,
    "HD_WALLET_NOT_CONFIGURED"
  );
}

/**
 * Derives a brand-new unique one-time withdrawal relay address on isolated branch `m/44'/60'/0'/1/{index}`.
 */
export function deriveBep20WithdrawalRelayAddress(
  addressIndex: number
): DerivedWithdrawalRelayChild {
  const env = getEnv();
  const phrase = env.HD_WALLET_MNEMONIC?.trim();
  if (!phrase || !Mnemonic.isValidMnemonic(phrase)) {
    throw new AppError(
      "HD_WALLET_MNEMONIC is required to derive unique withdrawal relay addresses.",
      503,
      "HD_WALLET_NOT_CONFIGURED"
    );
  }
  const derivationPath = buildWithdrawalRelayBip44Path(addressIndex);
  const child = HDNodeWallet.fromPhrase(phrase, undefined, derivationPath);
  return {
    addressIndex,
    derivationPath,
    relayAddress: ethers.getAddress(child.address),
  };
}

/**
 * Ephemerally derives the child private signer for sweeping funds from `m/44'/60'/0'/0/{index}`.
 * Strictly server/worker-side; private keys are never logged or persisted to the database.
 */
export function deriveBep20SweepSigner(
  addressIndex: number,
  provider: ethers.Provider
): HDNodeWallet {
  const env = getEnv();
  const phrase = env.HD_WALLET_MNEMONIC?.trim();
  if (!phrase || !Mnemonic.isValidMnemonic(phrase)) {
    throw new AppError(
      "HD_WALLET_MNEMONIC is required to sign BEP-20 master-wallet auto-sweeps.",
      503,
      "SWEEP_MNEMONIC_UNCONFIGURED"
    );
  }
  const derivationPath = buildBip44Path(addressIndex);
  return HDNodeWallet.fromPhrase(phrase, undefined, derivationPath).connect(provider);
}

/**
 * Ephemerally derives the unique relay wallet signer (`m/44'/60'/0'/1/{index}`) for Hop-2 payouts.
 */
export function deriveBep20WithdrawalRelaySigner(
  addressIndex: number,
  provider: ethers.Provider
): HDNodeWallet {
  const env = getEnv();
  const phrase = env.HD_WALLET_MNEMONIC?.trim();
  if (!phrase || !Mnemonic.isValidMnemonic(phrase)) {
    throw new AppError(
      "HD_WALLET_MNEMONIC is required to sign Hop-2 unique relay wallet payouts.",
      503,
      "WITHDRAWAL_MNEMONIC_UNCONFIGURED"
    );
  }
  const derivationPath = buildWithdrawalRelayBip44Path(addressIndex);
  return HDNodeWallet.fromPhrase(phrase, undefined, derivationPath).connect(provider);
}

/**
 * Instantiates the dedicated micro-BNB hot gas wallet strictly inside server/worker code.
 */
export function getHotGasWalletSigner(
  provider?: ethers.Provider
): ethers.Wallet | HDNodeWallet {
  const env = getEnv();
  const raw = env.HOT_GAS_WALLET_PRIVATE_KEY?.trim();
  if (!raw) {
    throw new AppError(
      "HOT_GAS_WALLET_PRIVATE_KEY is required to fund BNB gas for BEP-20 transfers.",
      503,
      "HOT_GAS_WALLET_UNCONFIGURED"
    );
  }
  return parseFlexibleWalletSigner(raw, "HOT_GAS_WALLET_PRIVATE_KEY", provider);
}

/**
 * Resolves the Master Wallet signer for Hop-1 (`Master Wallet -> Unique Relay Wallet`).
 * Resolution order:
 *  1. Dedicated `MASTER_WALLET_PRIVATE_KEY` (hex key or BIP-39 mnemonic).
 *  2. `HOT_GAS_WALLET_PRIVATE_KEY` if its derived address matches `MASTER_SWEEP_WALLET_ADDRESS`.
 *  3. `HD_WALLET_MNEMONIC` account `m/44'/60'/0'/0/0` if it matches `MASTER_SWEEP_WALLET_ADDRESS`.
 */
export function getMasterWalletSigner(
  provider?: ethers.Provider
): {
  signer: ethers.Wallet | HDNodeWallet;
  source: "MASTER_WALLET_PRIVATE_KEY" | "HOT_GAS_WALLET_PRIVATE_KEY" | "HD_WALLET_MNEMONIC_ROOT";
} {
  const env = getEnv();
  const expectedMaster = getMasterSweepWalletAddress();

  const dedicatedRaw = env.MASTER_WALLET_PRIVATE_KEY?.trim();
  if (dedicatedRaw) {
    const signer = parseFlexibleWalletSigner(dedicatedRaw, "MASTER_WALLET_PRIVATE_KEY", provider);
    if (expectedMaster && signer.address.toLowerCase() !== expectedMaster.toLowerCase()) {
      throw new AppError(
        `MASTER_WALLET_PRIVATE_KEY resolves to ${signer.address}, which does not match MASTER_SWEEP_WALLET_ADDRESS (${expectedMaster}).`,
        500,
        "MASTER_WALLET_ADDRESS_MISMATCH"
      );
    }
    return { signer, source: "MASTER_WALLET_PRIVATE_KEY" };
  }

  // Check if HOT_GAS_WALLET_PRIVATE_KEY IS the master wallet
  if (env.HOT_GAS_WALLET_PRIVATE_KEY?.trim() && expectedMaster) {
    try {
      const candidate = parseFlexibleWalletSigner(
        env.HOT_GAS_WALLET_PRIVATE_KEY,
        "HOT_GAS_WALLET_PRIVATE_KEY",
        provider
      );
      if (candidate.address.toLowerCase() === expectedMaster.toLowerCase()) {
        return { signer: candidate, source: "HOT_GAS_WALLET_PRIVATE_KEY" };
      }
    } catch {
      // fall through
    }
  }

  // Check if HD_WALLET_MNEMONIC account 0 IS the master wallet
  const phrase = env.HD_WALLET_MNEMONIC?.trim();
  if (phrase && expectedMaster && Mnemonic.isValidMnemonic(phrase)) {
    const rootChild = HDNodeWallet.fromPhrase(phrase, undefined, `${BIP44_ETH_BSC_BASE_PATH}/0`);
    if (rootChild.address.toLowerCase() === expectedMaster.toLowerCase()) {
      return {
        signer: provider ? rootChild.connect(provider) : rootChild,
        source: "HD_WALLET_MNEMONIC_ROOT",
      };
    }
  }

  throw new AppError(
    "Master Wallet signer is not configured for automated payouts. Set MASTER_WALLET_PRIVATE_KEY (matching MASTER_SWEEP_WALLET_ADDRESS) in your Vercel Production environment variables.",
    503,
    "MASTER_WALLET_SIGNER_UNCONFIGURED"
  );
}

/**
 * Non-throwing probe used by status endpoints and admin telemetry.
 */
export function inspectMasterWalletSignerConfig(): {
  configured: boolean;
  masterAddress: string | null;
  source: string | null;
  reason?: string;
} {
  try {
    const { signer, source } = getMasterWalletSigner();
    return {
      configured: true,
      masterAddress: ethers.getAddress(signer.address),
      source,
    };
  } catch (err) {
    return {
      configured: false,
      masterAddress: getMasterSweepWalletAddress(),
      source: null,
      reason: err instanceof Error ? err.message : String(err),
    };
  }
}
