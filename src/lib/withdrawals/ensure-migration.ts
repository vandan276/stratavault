import type { PoolClient } from "pg";
import { withSystemContext } from "@/lib/db/pool";

export interface Migration0015Status {
  applied: boolean;
  newlyApplied: boolean;
  error?: string;
}

const MIGRATION_0015_LOCK_ID = 700015;

const MIGRATION_0015_STATEMENTS: readonly string[] = [
  `CREATE SEQUENCE IF NOT EXISTS public.bep20_withdrawal_address_index_seq
     START WITH 1
     INCREMENT BY 1
     NO MINVALUE
     NO MAXVALUE
     CACHE 1`,

  `ALTER TABLE public.wallet_addresses
     ADD COLUMN IF NOT EXISTS bscscan_verified BOOLEAN NOT NULL DEFAULT FALSE,
     ADD COLUMN IF NOT EXISTS bscscan_verified_at TIMESTAMPTZ,
     ADD COLUMN IF NOT EXISTS bscscan_verification_tier TEXT,
     ADD COLUMN IF NOT EXISTS bscscan_proof JSONB NOT NULL DEFAULT '{}'::jsonb`,

  `CREATE TABLE IF NOT EXISTS public.withdrawal_otps (
     id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
     user_id             UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
     source_wallet       TEXT NOT NULL CHECK (source_wallet IN ('roi', 'referral')),
     amount              NUMERIC(36, 18) NOT NULL CHECK (amount > 0),
     destination_address TEXT NOT NULL,
     beneficiary_label   TEXT,
     otp_hash            TEXT NOT NULL,
     attempts            INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
     max_attempts        INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
     expires_at          TIMESTAMPTZ NOT NULL,
     consumed_at         TIMESTAMPTZ,
     created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
   )`,

  `CREATE INDEX IF NOT EXISTS idx_withdrawal_otps_user_created
     ON public.withdrawal_otps (user_id, created_at DESC)`,

  `CREATE INDEX IF NOT EXISTS idx_withdrawal_otps_expires
     ON public.withdrawal_otps (expires_at) WHERE consumed_at IS NULL`,

  `CREATE TABLE IF NOT EXISTS public.bep20_withdrawal_payouts (
     id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
     withdrawal_id          UUID NOT NULL UNIQUE REFERENCES public.crypto_withdrawals(id) ON DELETE CASCADE,
     user_id                UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
     destination_address    TEXT NOT NULL,
     amount_usdt            NUMERIC(36, 18) NOT NULL CHECK (amount_usdt > 0),
     relay_address_index    BIGINT NOT NULL UNIQUE,
     relay_derivation_path  TEXT NOT NULL,
     relay_address          TEXT NOT NULL UNIQUE,
     master_wallet          TEXT NOT NULL,
     master_tx_hash         TEXT,
     gas_tx_hash            TEXT,
     gas_bnb_sent           NUMERIC(36, 18),
     user_tx_hash           TEXT UNIQUE,
     block_number           BIGINT,
     confirmations          INTEGER NOT NULL DEFAULT 0 CHECK (confirmations >= 0),
     required_confirmations INTEGER NOT NULL DEFAULT 15 CHECK (required_confirmations > 0),
     status                 TEXT NOT NULL DEFAULT 'PENDING'
                            CHECK (status IN (
                              'PENDING',
                              'MASTER_SENT',
                              'RELAY_GAS_FUNDED',
                              'USER_BROADCASTED',
                              'CONFIRMING',
                              'COMPLETED',
                              'FAILED'
                            )),
     retry_count            INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
     error_log              TEXT,
     last_checked_at        TIMESTAMPTZ,
     bscscan_verified_at    TIMESTAMPTZ,
     completed_at           TIMESTAMPTZ,
     bnb_reclaim_tx_hash    TEXT,
     bnb_reclaimed_amount   NUMERIC(36, 18) NOT NULL DEFAULT 0,
     bnb_reclaimed_at       TIMESTAMPTZ,
     created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
     updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
   )`,

  `CREATE INDEX IF NOT EXISTS idx_bep20_withdrawal_payouts_user
     ON public.bep20_withdrawal_payouts (user_id, created_at DESC)`,

  `CREATE INDEX IF NOT EXISTS idx_bep20_withdrawal_payouts_status
     ON public.bep20_withdrawal_payouts (status, updated_at ASC)`,

  `CREATE INDEX IF NOT EXISTS idx_bep20_withdrawal_payouts_relay_lower
     ON public.bep20_withdrawal_payouts (LOWER(relay_address))`,

  `ALTER TABLE public.withdrawal_otps ENABLE ROW LEVEL SECURITY`,

  `ALTER TABLE public.bep20_withdrawal_payouts ENABLE ROW LEVEL SECURITY`,

  `DROP POLICY IF EXISTS withdrawal_otps_system_only ON public.withdrawal_otps`,

  `CREATE POLICY withdrawal_otps_system_only ON public.withdrawal_otps
     FOR ALL USING (
       public.is_system_context()
       OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin'])
     )
     WITH CHECK (
       public.is_system_context()
       OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin'])
     )`,

  `DROP POLICY IF EXISTS bep20_withdrawal_payouts_user_select ON public.bep20_withdrawal_payouts`,

  `CREATE POLICY bep20_withdrawal_payouts_user_select ON public.bep20_withdrawal_payouts
     FOR SELECT USING (
       user_id = public.current_app_user_id()
       OR public.is_system_context()
       OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin', 'compliance_officer', 'support_admin', 'auditor'])
     )`,

  `DROP POLICY IF EXISTS bep20_withdrawal_payouts_system_write ON public.bep20_withdrawal_payouts`,

  `CREATE POLICY bep20_withdrawal_payouts_system_write ON public.bep20_withdrawal_payouts
     FOR ALL USING (
       public.is_system_context()
       OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin'])
     )
     WITH CHECK (
       public.is_system_context()
       OR public.current_user_has_role(ARRAY['super_admin', 'finance_admin'])
     )`,

  `DO $$
   BEGIN
     IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stratavault_app') THEN
       GRANT SELECT, INSERT, UPDATE, DELETE ON public.withdrawal_otps TO stratavault_app;
       GRANT SELECT, INSERT, UPDATE, DELETE ON public.bep20_withdrawal_payouts TO stratavault_app;
       GRANT USAGE, SELECT ON SEQUENCE public.bep20_withdrawal_address_index_seq TO stratavault_app;
     END IF;
   END $$`,
];

async function checkMigration0015Objects(client: PoolClient): Promise<boolean> {
  const res = await client.query<{
    has_payouts: boolean;
    has_otps: boolean;
    has_seq: boolean;
    has_bscscan_col: boolean;
  }>(
    `SELECT
      (to_regclass('public.bep20_withdrawal_payouts') IS NOT NULL) AS has_payouts,
      (to_regclass('public.withdrawal_otps') IS NOT NULL) AS has_otps,
      (to_regclass('public.bep20_withdrawal_address_index_seq') IS NOT NULL) AS has_seq,
      EXISTS (
        SELECT 1
        FROM pg_attribute
        WHERE attrelid = to_regclass('public.wallet_addresses')
          AND attname = 'bscscan_verified'
          AND NOT attisdropped
      ) AS has_bscscan_col`
  );
  const row = res.rows[0];
  return Boolean(row?.has_payouts && row?.has_otps && row?.has_seq && row?.has_bscscan_col);
}

let cachedApplied = false;
let inFlightPromise: Promise<Migration0015Status> | null = null;

/**
 * Automatically ensures migration `0015_bep20_auto_withdrawal_and_otp.sql`
 * is applied (idempotently, protected by a PostgreSQL transaction advisory lock).
 * Fast no-op once verified in memory. Never throws on non-DDL DB roles.
 */
export async function ensureWithdrawalMigration0015(): Promise<Migration0015Status> {
  if (cachedApplied) {
    return { applied: true, newlyApplied: false };
  }
  if (inFlightPromise) {
    return inFlightPromise;
  }

  inFlightPromise = (async (): Promise<Migration0015Status> => {
    try {
      // Fast read-only check first (avoids taking advisory lock when already applied)
      const alreadyPresent = await withSystemContext(async (client) =>
        checkMigration0015Objects(client)
      );
      if (alreadyPresent) {
        cachedApplied = true;
        return { applied: true, newlyApplied: false };
      }

      // Apply idempotent migration 0015 under transaction-scoped advisory lock
      const appliedNow = await withSystemContext(async (client) => {
        await client.query(`SELECT pg_advisory_xact_lock($1)`, [MIGRATION_0015_LOCK_ID]);

        // Re-check after acquiring lock in case a concurrent worker applied it
        if (await checkMigration0015Objects(client)) {
          return false;
        }

        for (const stmt of MIGRATION_0015_STATEMENTS) {
          await client.query(stmt);
        }

        // Record in schema_migrations if the tracking table exists
        const trackRes = await client.query<{ has_tracker: boolean }>(
          `SELECT (to_regclass('public.schema_migrations') IS NOT NULL) AS has_tracker`
        );
        if (trackRes.rows[0]?.has_tracker) {
          await client.query(
            `INSERT INTO public.schema_migrations (filename)
             VALUES ('0015_bep20_auto_withdrawal_and_otp.sql')
             ON CONFLICT (filename) DO NOTHING`
          );
        }

        return true;
      });

      const verified = await withSystemContext(async (client) =>
        checkMigration0015Objects(client)
      );
      if (verified) {
        cachedApplied = true;
        return { applied: true, newlyApplied: appliedNow };
      }
      return { applied: false, newlyApplied: false, error: "Schema verification incomplete." };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[migration-0015] Auto-bootstrap skipped:", msg);
      return { applied: false, newlyApplied: false, error: msg };
    } finally {
      inFlightPromise = null;
    }
  })();

  return inFlightPromise;
}
