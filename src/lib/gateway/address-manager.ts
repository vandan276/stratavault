import type { PoolClient } from "pg";
import { withSystemContext } from "@/lib/db/pool";
import {
  deriveHdDepositAddress,
  isValidNetworkAddress,
  normalizeBep20Address,
} from "@/lib/blockchain/address";
import { getGatewayNetworkConfig } from "@/lib/gateway/networks";
import { recordAuditLog } from "@/lib/audit/logger";
import { AppError } from "@/lib/security/http";

export interface AssignedDepositAddress {
  addressId: string;
  userId: string;
  networkCode: "BEP20" | "TRC20";
  tokenSymbol: string;
  address: string;
  addressSource: "hd_xpub" | "custody_pool" | "treasury_shared";
  derivationPath: string | null;
  derivationIndex: number | null;
  isUniquePerUser: boolean;
}

async function mirrorWalletAddress(
  client: PoolClient,
  input: {
    userId: string;
    networkCode: "BEP20" | "TRC20";
    address: string;
    label: string;
  }
) {
  await client.query(
    `INSERT INTO public.wallet_addresses (
      user_id, currency, network, address, address_purpose, label, is_active
    ) VALUES ($1, 'USDT', $2, $3, 'deposit', $4, TRUE)
    ON CONFLICT (user_id, network, address, address_purpose) DO UPDATE
    SET is_active = TRUE, label = EXCLUDED.label`,
    [input.userId, input.networkCode, input.address, input.label]
  );
}

/**
 * Inbuilt wallet address management service.
 * Assigns a deterministic HD public-key derived address (xpub/tpub), a claimed custody pool
 * address, or the verified platform treasury deposit address. Never stores private keys.
 */
export async function assignOrGetUserDepositAddress(
  client: PoolClient,
  userId: string,
  networkCode: "BEP20" | "TRC20",
  tokenSymbol = "USDT"
): Promise<AssignedDepositAddress> {
  const netCfg = await getGatewayNetworkConfig(client, networkCode, tokenSymbol);
  if (!netCfg.isActive || !netCfg.token.isActive) {
    throw new AppError(
      `${networkCode} ${tokenSymbol} deposits are currently disabled by platform policy.`,
      403,
      "NETWORK_DISABLED"
    );
  }

  // 1. Check if the user already has an active unique deposit address on this network
  const existingRes = await client.query<{
    id: string;
    address: string;
    address_source: "hd_xpub" | "custody_pool" | "treasury_shared";
    derivation_path: string | null;
    derivation_index: string | null;
    is_unique_per_user: boolean;
  }>(
    `SELECT id, address, address_source, derivation_path, derivation_index::text, is_unique_per_user
     FROM public.crypto_deposit_addresses
     WHERE user_id = $1 AND network_code = $2 AND token_symbol = $3 AND is_active = TRUE
     LIMIT 1`,
    [userId, networkCode, tokenSymbol]
  );

  const existing = existingRes.rows[0];
  // If user already holds a unique address, always reuse their dedicated custody address
  if (existing && existing.is_unique_per_user) {
    return {
      addressId: existing.id,
      userId,
      networkCode,
      tokenSymbol,
      address: existing.address,
      addressSource: existing.address_source,
      derivationPath: existing.derivation_path,
      derivationIndex: existing.derivation_index ? Number(existing.derivation_index) : null,
      isUniquePerUser: true,
    };
  }

  // 2. If HD XPUB/TPUB is configured, upgrade user to a unique deterministic address
  if (netCfg.hdEnabled) {
    if (existing && !existing.is_unique_per_user) {
      await client.query(
        `UPDATE public.crypto_deposit_addresses SET is_active = FALSE WHERE id = $1`,
        [existing.id]
      );
    }

    let derivedAddr: { address: string; publicKeyHex: string; derivationPath: string };
    let seqIndex: number;

    // Guard against pre-existing collisions in the address table by advancing index safely
    for (let attempt = 0; attempt < 10; attempt++) {
      const seqRes = await client.query<{ next_idx: string }>(
        `SELECT nextval('public.crypto_deposit_derivation_seq')::text AS next_idx`
      );
      seqIndex = Number(seqRes.rows[0]!.next_idx);
      derivedAddr = deriveHdDepositAddress(netCfg.hdXpub, networkCode, seqIndex);

      const collision = await client.query<{ id: string }>(
        `SELECT id FROM public.crypto_deposit_addresses
         WHERE network_code = $1 AND LOWER(address) = LOWER($2)`,
        [networkCode, derivedAddr.address]
      );
      if (collision.rowCount === 0) {
        const ins = await client.query<{ id: string }>(
          `INSERT INTO public.crypto_deposit_addresses (
            user_id, network_code, token_symbol, address, derivation_index,
            derivation_path, address_source, public_key_hex, is_unique_per_user,
            is_active, assigned_at
          ) VALUES ($1, $2, $3, $4, $5, $6, 'hd_xpub', $7, TRUE, TRUE, NOW())
          RETURNING id`,
          [
            userId,
            networkCode,
            tokenSymbol,
            derivedAddr.address,
            seqIndex,
            derivedAddr.derivationPath,
            derivedAddr.publicKeyHex,
          ]
        );
        await mirrorWalletAddress(client, {
          userId,
          networkCode,
          address: derivedAddr.address,
          label: `Gateway HD ${networkCode} (${derivedAddr.derivationPath})`,
        });

        await recordAuditLog(client, {
          actorUserId: userId,
          actorRole: "system",
          eventType: "gateway.address_derived",
          resourceType: "crypto_deposit_address",
          resourceId: ins.rows[0]!.id,
          details: {
            networkCode,
            address: derivedAddr.address,
            source: "hd_xpub",
            derivationIndex: seqIndex,
          },
        });

        return {
          addressId: ins.rows[0]!.id,
          userId,
          networkCode,
          tokenSymbol,
          address: derivedAddr.address,
          addressSource: "hd_xpub",
          derivationPath: derivedAddr.derivationPath,
          derivationIndex: seqIndex,
          isUniquePerUser: true,
        };
      }
    }
    throw new AppError(
      "Unable to allocate unique HD deposit address without index collision.",
      500,
      "HD_DERIVATION_COLLISION"
    );
  }

  // 3. Try claiming an unassigned address from custody_pool
  const poolClaimRes = await client.query<{ id: string; address: string }>(
    `SELECT id, address FROM public.crypto_deposit_addresses
     WHERE network_code = $1
       AND token_symbol = $2
       AND address_source = 'custody_pool'
       AND user_id IS NULL
       AND is_active = TRUE
     ORDER BY created_at ASC
     FOR UPDATE SKIP LOCKED
     LIMIT 1`,
    [networkCode, tokenSymbol]
  );

  if (poolClaimRes.rows[0]) {
    if (existing && !existing.is_unique_per_user) {
      await client.query(
        `UPDATE public.crypto_deposit_addresses SET is_active = FALSE WHERE id = $1`,
        [existing.id]
      );
    }

    const claimed = poolClaimRes.rows[0];
    await client.query(
      `UPDATE public.crypto_deposit_addresses
       SET user_id = $1, is_unique_per_user = TRUE, assigned_at = NOW()
       WHERE id = $2`,
      [userId, claimed.id]
    );
    await mirrorWalletAddress(client, {
      userId,
      networkCode,
      address: claimed.address,
      label: `Gateway Custody ${networkCode}`,
    });

    return {
      addressId: claimed.id,
      userId,
      networkCode,
      tokenSymbol,
      address: claimed.address,
      addressSource: "custody_pool",
      derivationPath: null,
      derivationIndex: null,
      isUniquePerUser: true,
    };
  }

  // 4. Shared treasury address fallback (requires txHash/payment reference reconciliation)
  if (!netCfg.treasuryAddress) {
    throw new AppError(
      `Deposit address infrastructure for ${networkCode} is not configured. Configure HD_XPUB_${networkCode}, custody pool addresses, or treasury address in Super Admin Network Management.`,
      503,
      "DEPOSIT_ADDRESS_UNCONFIGURED"
    );
  }

  const normalizedTreasury =
    networkCode === "BEP20"
      ? normalizeBep20Address(netCfg.treasuryAddress)
      : netCfg.treasuryAddress.trim();

  if (existing && existing.address.toLowerCase() === normalizedTreasury.toLowerCase()) {
    return {
      addressId: existing.id,
      userId,
      networkCode,
      tokenSymbol,
      address: existing.address,
      addressSource: "treasury_shared",
      derivationPath: null,
      derivationIndex: null,
      isUniquePerUser: false,
    };
  }

  if (existing) {
    await client.query(
      `UPDATE public.crypto_deposit_addresses SET is_active = FALSE WHERE id = $1`,
      [existing.id]
    );
  }

  const insertedShared = await client.query<{ id: string }>(
    `INSERT INTO public.crypto_deposit_addresses (
      user_id, network_code, token_symbol, address, address_source,
      is_unique_per_user, is_active, assigned_at
    ) VALUES ($1, $2, $3, $4, 'treasury_shared', FALSE, TRUE, NOW())
    RETURNING id`,
    [userId, networkCode, tokenSymbol, normalizedTreasury]
  );

  await mirrorWalletAddress(client, {
    userId,
    networkCode,
    address: normalizedTreasury,
    label: `Treasury Deposit (${networkCode})`,
  });

  return {
    addressId: insertedShared.rows[0]!.id,
    userId,
    networkCode,
    tokenSymbol,
    address: normalizedTreasury,
    addressSource: "treasury_shared",
    derivationPath: null,
    derivationIndex: null,
    isUniquePerUser: false,
  };
}

/**
 * Super Admin utility to bulk-import pre-generated public custody deposit addresses
 * generated offline or by an HSM/KMS (never accepts private keys).
 */
export async function importCustodyPoolAddresses(input: {
  adminUserId: string;
  networkCode: "BEP20" | "TRC20";
  addresses: string[];
}) {
  const cleaned: string[] = [];
  for (const raw of input.addresses) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (!isValidNetworkAddress(input.networkCode, trimmed)) {
      throw new AppError(
        `Invalid ${input.networkCode} address in custody import: ${trimmed}`,
        400,
        "INVALID_CUSTODY_ADDRESS"
      );
    }
    cleaned.push(
      input.networkCode === "BEP20" ? normalizeBep20Address(trimmed) : trimmed
    );
  }

  if (cleaned.length === 0) {
    throw new AppError("No valid addresses supplied for import.", 400, "EMPTY_IMPORT");
  }

  return withSystemContext(async (client) => {
    let added = 0;
    let skipped = 0;

    for (const addr of cleaned) {
      const exists = await client.query(
        `SELECT 1 FROM public.crypto_deposit_addresses
         WHERE network_code = $1 AND LOWER(address) = LOWER($2)`,
        [input.networkCode, addr]
      );
      if (exists.rowCount && exists.rowCount > 0) {
        skipped++;
        continue;
      }
      await client.query(
        `INSERT INTO public.crypto_deposit_addresses (
          user_id, network_code, token_symbol, address, address_source, is_unique_per_user, is_active
        ) VALUES (NULL, $1, 'USDT', $2, 'custody_pool', TRUE, TRUE)`,
        [input.networkCode, addr]
      );
      added++;
    }

    await recordAuditLog(client, {
      actorUserId: input.adminUserId,
      actorRole: "super_admin",
      eventType: "gateway.custody_pool_imported",
      resourceType: "crypto_network",
      details: { networkCode: input.networkCode, added, skipped },
    });

    return { networkCode: input.networkCode, added, skipped };
  });
}

export async function getMonitoredDepositAddresses(
  client: PoolClient,
  networkCode: "BEP20" | "TRC20"
): Promise<string[]> {
  const res = await client.query<{ address: string }>(
    `SELECT DISTINCT address FROM (
       SELECT address FROM public.crypto_deposit_addresses
       WHERE network_code = $1 AND is_active = TRUE
       UNION ALL
       SELECT treasury_address AS address FROM public.crypto_networks
       WHERE code = $1 AND treasury_address <> ''
     ) combined
     WHERE address IS NOT NULL AND address <> ''`,
    [networkCode]
  );
  return res.rows.map((r) => r.address);
}
