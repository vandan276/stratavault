import { ethers, HDNodeWallet, Mnemonic } from "ethers";
import { getEnv } from "@/lib/env";
import { AppError } from "@/lib/security/http";

export const BIP44_ETH_BSC_BASE_PATH = "m/44'/60'/0'/0";

export interface DerivedDepositChild {
  addressIndex: number;
  derivationPath: string;
  depositAddress: string;
  canAutoSweep: boolean;
}

export function buildBip44Path(index: number): string {
  if (!Number.isInteger(index) || index < 0) {
    throw new AppError(`Invalid BIP-44 address index: ${index}`, 400, "INVALID_HD_INDEX");
  }
  return `${BIP44_ETH_BSC_BASE_PATH}/${index}`;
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
 * Instantiates the dedicated micro-BNB hot gas wallet strictly inside the sweep worker.
 */
export function getHotGasWalletSigner(provider: ethers.Provider): ethers.Wallet {
  const env = getEnv();
  const rawKey = env.HOT_GAS_WALLET_PRIVATE_KEY?.trim();
  if (!rawKey) {
    throw new AppError(
      "HOT_GAS_WALLET_PRIVATE_KEY is required to fund BNB gas for BEP-20 auto-sweeps.",
      503,
      "HOT_GAS_WALLET_UNCONFIGURED"
    );
  }
  const normalized = rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`;
  return new ethers.Wallet(normalized, provider);
}
