import type { PoolClient } from "pg";
import {
  add,
  d,
  Decimal,
  eq,
  gt,
  gte,
  lt,
  sub,
  toDbNumeric,
  zero,
} from "@/lib/math/decimal";
import { AppError } from "@/lib/security/http";

export type LedgerTransactionType =
  | "deposit_pending"
  | "deposit_credited"
  | "investment_allocation"
  | "investment_maturity_principal"
  | "distribution_payout"
  | "withdrawal_hold"
  | "withdrawal_release"
  | "withdrawal_settled"
  | "referral_accrual"
  | "referral_payout"
  | "fee_collection"
  | "funding_pool_injection"
  | "reversal"
  | "adjustment";

export type LedgerAccountCategory =
  | "user_available"
  | "user_pending"
  | "user_restricted"
  | "user_invested_principal"
  | "user_roi_wallet"
  | "user_referral_pending"
  | "user_referral_available"
  | "platform_treasury_bep20"
  | "platform_treasury_trc20"
  | "platform_fee_revenue"
  | "platform_yield_funding_pool"
  | "platform_referral_funding_pool"
  | "platform_external_clearing"
  | "platform_suspense";

export interface LedgerLegInput {
  accountId: string;
  userId?: string | null;
  entryType: "DEBIT" | "CREDIT";
  amount: string | Decimal;
}

export interface PostLedgerTransactionInput {
  referenceId: string;
  userId?: string | null;
  transactionType: LedgerTransactionType;
  currency?: string;
  amount: string | Decimal;
  description: string;
  metadata?: Record<string, unknown>;
  createdBy?: string | null;
  reversalOfTransactionId?: string | null;
  legs: LedgerLegInput[];
}

export async function getSystemLedgerAccountId(
  client: PoolClient,
  category: LedgerAccountCategory,
  currency = "USDT"
): Promise<string> {
  const res = await client.query<{ id: string }>(
    `SELECT id FROM public.ledger_accounts
     WHERE is_system = TRUE AND account_category = $1 AND currency = $2`,
    [category, currency]
  );
  if (!res.rows[0]) {
    throw new AppError(
      `System ledger account not provisioned: ${category} (${currency})`,
      500,
      "MISSING_LEDGER_ACCOUNT"
    );
  }
  return res.rows[0].id;
}

export async function getUserLedgerAccountId(
  client: PoolClient,
  userId: string,
  category: LedgerAccountCategory,
  currency = "USDT"
): Promise<string> {
  const res = await client.query<{ id: string }>(
    `SELECT id FROM public.ledger_accounts
     WHERE user_id = $1 AND account_category = $2 AND currency = $3`,
    [userId, category, currency]
  );
  if (res.rows[0]) return res.rows[0].id;

  // Auto-provision user sub-account if missing
  const inserted = await client.query<{ id: string }>(
    `INSERT INTO public.ledger_accounts (
      user_id, account_code, account_type, account_category, currency, is_system
    ) VALUES ($1, $2, 'liability', $3, $4, FALSE)
    ON CONFLICT (account_code) DO UPDATE SET account_category = EXCLUDED.account_category
    RETURNING id`,
    [userId, `USR:${userId}:${category}:${currency}`, category, currency]
  );
  return inserted.rows[0]!.id;
}

/**
 * Computes exact account balance from immutable ledger_entries.
 * Assets & Expenses carry normal DEBIT balance (`debits - credits`).
 * Liabilities, Equity & Revenue carry normal CREDIT balance (`credits - debits`).
 */
export async function getLedgerAccountBalance(
  client: PoolClient,
  accountId: string
): Promise<Decimal> {
  const res = await client.query<{
    account_type: string;
    total_debits: string;
    total_credits: string;
  }>(
    `SELECT
      la.account_type,
      COALESCE(SUM(CASE WHEN le.entry_type = 'DEBIT' THEN le.amount ELSE 0 END), 0)::text AS total_debits,
      COALESCE(SUM(CASE WHEN le.entry_type = 'CREDIT' THEN le.amount ELSE 0 END), 0)::text AS total_credits
     FROM public.ledger_accounts la
     LEFT JOIN public.ledger_entries le ON le.account_id = la.id
     WHERE la.id = $1
     GROUP BY la.account_type`,
    [accountId]
  );
  const row = res.rows[0];
  if (!row) {
    throw new AppError("Ledger account not found.", 404, "LEDGER_ACCOUNT_NOT_FOUND");
  }
  const debits = d(row.total_debits);
  const credits = d(row.total_credits);
  if (row.account_type === "asset" || row.account_type === "expense") {
    return sub(debits, credits);
  }
  return sub(credits, debits);
}

/**
 * Posts an idempotent, balanced double-entry transaction into PostgreSQL.
 * Enforces exact decimal equality between total DEBITs and total CREDITs.
 */
export async function postLedgerTransaction(
  client: PoolClient,
  input: PostLedgerTransactionInput
): Promise<{ transactionId: string; idempotentHit: boolean }> {
  const currency = input.currency ?? "USDT";

  // Idempotency check
  const existing = await client.query<{ id: string }>(
    `SELECT id FROM public.ledger_transactions WHERE reference_id = $1`,
    [input.referenceId]
  );
  if (existing.rows[0]) {
    return { transactionId: existing.rows[0].id, idempotentHit: true };
  }

  if (input.legs.length < 2) {
    throw new AppError(
      "Double-entry ledger transaction requires at least 2 legs.",
      400,
      "INVALID_LEDGER_LEGS"
    );
  }

  let debitTotal = zero();
  let creditTotal = zero();

  for (const leg of input.legs) {
    const amt = d(leg.amount);
    if (!gt(amt, 0)) {
      throw new AppError("Ledger leg amount must be positive.", 400, "INVALID_LEDGER_AMOUNT");
    }
    if (leg.entryType === "DEBIT") debitTotal = add(debitTotal, amt);
    else creditTotal = add(creditTotal, amt);
  }

  if (!eq(debitTotal, creditTotal)) {
    throw new AppError(
      `Unbalanced ledger posting rejected: debits=${debitTotal.toString()} credits=${creditTotal.toString()}`,
      500,
      "UNBALANCED_LEDGER_TRANSACTION"
    );
  }

  const txAmount = toDbNumeric(d(input.amount), 18);
  const txRes = await client.query<{ id: string }>(
    `INSERT INTO public.ledger_transactions (
      reference_id, user_id, transaction_type, currency, amount,
      status, description, metadata, reversal_of_transaction_id, created_by
    ) VALUES ($1, $2, $3, $4, $5, 'posted', $6, $7::jsonb, $8, $9)
    RETURNING id`,
    [
      input.referenceId,
      input.userId ?? null,
      input.transactionType,
      currency,
      txAmount,
      input.description,
      JSON.stringify(input.metadata ?? {}),
      input.reversalOfTransactionId ?? null,
      input.createdBy ?? null,
    ]
  );

  const transactionId = txRes.rows[0]!.id;

  for (const leg of input.legs) {
    await client.query(
      `INSERT INTO public.ledger_entries (
        transaction_id, account_id, user_id, entry_type, amount, currency
      ) VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        transactionId,
        leg.accountId,
        leg.userId ?? null,
        leg.entryType,
        toDbNumeric(leg.amount, 18),
        currency,
      ]
    );
  }

  return { transactionId, idempotentHit: false };
}

/**
 * Locks and updates the user's wallet snapshot inside the SAME DB transaction
 * as the ledger entries, preventing negative balances and race conditions.
 */
export async function lockAndAdjustWallet(
  client: PoolClient,
  userId: string,
  currency: string,
  deltas: {
    availableDelta?: string | Decimal;
    pendingDelta?: string | Decimal;
    restrictedDelta?: string | Decimal;
    investedDelta?: string | Decimal;
    distributionsDelta?: string | Decimal;
    roiDelta?: string | Decimal;
    referralDelta?: string | Decimal;
  }
) {
  const walletRes = await client.query<{
    id: string;
    available_balance: string;
    pending_balance: string;
    restricted_balance: string;
    invested_balance: string;
    approved_distributions_total: string;
    roi_balance: string;
    referral_balance: string;
  }>(
    `SELECT id, available_balance::text, pending_balance::text,
            restricted_balance::text, invested_balance::text,
            approved_distributions_total::text,
            roi_balance::text, referral_balance::text
     FROM public.wallets
     WHERE user_id = $1 AND currency = $2
     FOR UPDATE`,
    [userId, currency]
  );

  const w = walletRes.rows[0];
  if (!w) {
    throw new AppError("User wallet not found.", 404, "WALLET_NOT_FOUND");
  }

  const nextAvailable = add(w.available_balance, deltas.availableDelta ?? 0);
  const nextPending = add(w.pending_balance, deltas.pendingDelta ?? 0);
  const nextRestricted = add(w.restricted_balance, deltas.restrictedDelta ?? 0);
  const nextInvested = add(w.invested_balance, deltas.investedDelta ?? 0);
  const nextDist = add(w.approved_distributions_total, deltas.distributionsDelta ?? 0);
  const nextRoi = add(w.roi_balance, deltas.roiDelta ?? 0);
  const nextReferral = add(w.referral_balance, deltas.referralDelta ?? 0);

  if (
    lt(nextAvailable, 0) ||
    lt(nextPending, 0) ||
    lt(nextRestricted, 0) ||
    lt(nextInvested, 0) ||
    lt(nextRoi, 0) ||
    lt(nextReferral, 0)
  ) {
    throw new AppError(
      "Insufficient available or unlocked wallet balance for requested operation.",
      400,
      "INSUFFICIENT_BALANCE"
    );
  }

  await client.query(
    `UPDATE public.wallets
     SET available_balance = $1,
         pending_balance = $2,
         restricted_balance = $3,
         invested_balance = $4,
         approved_distributions_total = $5,
         roi_balance = $6,
         referral_balance = $7
     WHERE id = $8`,
    [
      toDbNumeric(nextAvailable, 18),
      toDbNumeric(nextPending, 18),
      toDbNumeric(nextRestricted, 18),
      toDbNumeric(nextInvested, 18),
      toDbNumeric(nextDist, 18),
      toDbNumeric(nextRoi, 18),
      toDbNumeric(nextReferral, 18),
      w.id,
    ]
  );
}

/**
 * Super Admin manual credit/debit into a user's Main Available, ROI, or Referral wallet,
 * recorded strictly as a balanced double-entry ledger adjustment transaction.
 */
export async function adminAdjustUserWallet(
  client: PoolClient,
  input: {
    referenceId: string;
    userId: string;
    adminUserId: string;
    walletType: "available" | "roi" | "referral";
    operation: "add" | "remove";
    amount: string | Decimal;
    reason: string;
  }
) {
  const amt = d(input.amount);
  if (!gt(amt, 0)) {
    throw new AppError("Adjustment amount must be greater than zero.", 400, "INVALID_AMOUNT");
  }

  const category: LedgerAccountCategory =
    input.walletType === "roi"
      ? "user_roi_wallet"
      : input.walletType === "referral"
      ? "user_referral_available"
      : "user_available";

  const userAccountId = await getUserLedgerAccountId(client, input.userId, category, "USDT");
  const suspenseAccountId = await getSystemLedgerAccountId(client, "platform_suspense", "USDT");

  const legs: LedgerLegInput[] =
    input.operation === "add"
      ? [
          { accountId: suspenseAccountId, entryType: "DEBIT", amount: amt },
          { accountId: userAccountId, userId: input.userId, entryType: "CREDIT", amount: amt },
        ]
      : [
          { accountId: userAccountId, userId: input.userId, entryType: "DEBIT", amount: amt },
          { accountId: suspenseAccountId, entryType: "CREDIT", amount: amt },
        ];

  const tx = await postLedgerTransaction(client, {
    referenceId: input.referenceId,
    userId: input.userId,
    transactionType: "adjustment",
    currency: "USDT",
    amount: amt,
    description: `Admin ${input.operation} (${input.walletType.toUpperCase()} wallet): ${input.reason}`,
    metadata: {
      walletType: input.walletType,
      operation: input.operation,
      reason: input.reason,
      adminUserId: input.adminUserId,
    },
    createdBy: input.adminUserId,
    legs,
  });

  if (!tx.idempotentHit) {
    const signedDelta = input.operation === "add" ? amt : amt.negated();
    await lockAndAdjustWallet(client, input.userId, "USDT", {
      availableDelta: input.walletType === "available" ? signedDelta : undefined,
      roiDelta: input.walletType === "roi" ? signedDelta : undefined,
      referralDelta: input.walletType === "referral" ? signedDelta : undefined,
    });
  }

  return tx;
}

/**
 * Funds the verified external yield or referral revenue pool (Admin / Governance only).
 */
export async function recordVerifiedFundingPoolInjection(
  client: PoolClient,
  input: {
    referenceId: string;
    poolCategory: "platform_yield_funding_pool" | "platform_referral_funding_pool";
    amount: string | Decimal;
    fundingSourceReference: string;
    adminUserId: string;
  }
) {
  const clearingAccId = await getSystemLedgerAccountId(
    client,
    "platform_external_clearing"
  );
  const poolAccId = await getSystemLedgerAccountId(client, input.poolCategory);

  return postLedgerTransaction(client, {
    referenceId: input.referenceId,
    transactionType: "funding_pool_injection",
    amount: input.amount,
    description: `Verified external funding pool allocation (${input.fundingSourceReference})`,
    metadata: { fundingSourceReference: input.fundingSourceReference },
    createdBy: input.adminUserId,
    legs: [
      { accountId: clearingAccId, entryType: "DEBIT", amount: input.amount },
      { accountId: poolAccId, entryType: "CREDIT", amount: input.amount },
    ],
  });
}

/**
 * Reverses a previously posted ledger transaction by posting exact opposite legs.
 */
export async function reverseLedgerTransaction(
  client: PoolClient,
  input: {
    originalTransactionId: string;
    adminUserId: string;
    reason: string;
  }
) {
  const origRes = await client.query<{
    id: string;
    reference_id: string;
    user_id: string | null;
    currency: string;
    amount: string;
    status: string;
    transaction_type: string;
  }>(
    `SELECT id, reference_id, user_id, currency, amount::text, status, transaction_type
     FROM public.ledger_transactions
     WHERE id = $1
     FOR UPDATE`,
    [input.originalTransactionId]
  );

  const orig = origRes.rows[0];
  if (!orig) {
    throw new AppError("Original ledger transaction not found.", 404, "TX_NOT_FOUND");
  }
  if (orig.status === "reversed") {
    throw new AppError("Transaction has already been reversed.", 409, "ALREADY_REVERSED");
  }

  const entriesRes = await client.query<{
    account_id: string;
    user_id: string | null;
    entry_type: "DEBIT" | "CREDIT";
    amount: string;
    account_category: LedgerAccountCategory;
  }>(
    `SELECT le.account_id, le.user_id, le.entry_type, le.amount::text, la.account_category
     FROM public.ledger_entries le
     JOIN public.ledger_accounts la ON la.id = le.account_id
     WHERE le.transaction_id = $1`,
    [orig.id]
  );

  const reversedLegs: LedgerLegInput[] = entriesRes.rows.map((e) => ({
    accountId: e.account_id,
    userId: e.user_id,
    entryType: e.entry_type === "DEBIT" ? "CREDIT" : "DEBIT",
    amount: e.amount,
  }));

  // Adjust affected user wallet snapshot if user liability accounts changed
  for (const leg of entriesRes.rows) {
    if (!leg.user_id) continue;
    // Reversing a CREDIT decreases the liability; reversing a DEBIT increases it.
    const sign = leg.entry_type === "CREDIT" ? "-" : "";
    const delta = `${sign}${leg.amount}`;
    if (leg.account_category === "user_available") {
      await lockAndAdjustWallet(client, leg.user_id, orig.currency, { availableDelta: delta });
    } else if (leg.account_category === "user_pending") {
      await lockAndAdjustWallet(client, leg.user_id, orig.currency, { pendingDelta: delta });
    } else if (leg.account_category === "user_restricted") {
      await lockAndAdjustWallet(client, leg.user_id, orig.currency, { restrictedDelta: delta });
    } else if (leg.account_category === "user_invested_principal") {
      await lockAndAdjustWallet(client, leg.user_id, orig.currency, { investedDelta: delta });
    } else if (leg.account_category === "user_roi_wallet") {
      await lockAndAdjustWallet(client, leg.user_id, orig.currency, { roiDelta: delta });
    } else if (leg.account_category === "user_referral_available") {
      await lockAndAdjustWallet(client, leg.user_id, orig.currency, { referralDelta: delta });
    }
  }

  const posted = await postLedgerTransaction(client, {
    referenceId: `REV:${orig.reference_id}`,
    userId: orig.user_id,
    transactionType: "reversal",
    currency: orig.currency,
    amount: orig.amount,
    description: `Reversal of ${orig.reference_id}: ${input.reason}`,
    metadata: { originalTransactionId: orig.id, reason: input.reason },
    reversalOfTransactionId: orig.id,
    createdBy: input.adminUserId,
    legs: reversedLegs,
  });

  await client.query(
    `UPDATE public.ledger_transactions SET status = 'reversed' WHERE id = $1`,
    [orig.id]
  );

  return posted;
}

let ledgerDeleteTriggerBootstrapped = false;

/**
 * Idempotently upgrades the ledger immutability trigger functions so they still block all
 * normal UPDATE/DELETE queries while allowing Super Admin deletion strictly when
 * transaction-local `app.allow_superadmin_ledger_delete = 'true'` is set.
 */
export async function ensureLedgerDeleteTriggerSupport(client: PoolClient): Promise<void> {
  if (ledgerDeleteTriggerBootstrapped) return;

  await client.query(`SELECT pg_advisory_xact_lock(9140016)`);

  const check = await client.query<{ ok: boolean }>(
    `SELECT (
       pg_get_functiondef('public.prevent_ledger_entry_mutation()'::regprocedure) LIKE '%allow_superadmin_ledger_delete%'
       AND pg_get_functiondef('public.protect_ledger_transaction_mutation()'::regprocedure) LIKE '%allow_superadmin_ledger_delete%'
     ) AS ok`
  );

  if (!check.rows[0]?.ok) {
    await client.query(`
      CREATE OR REPLACE FUNCTION public.prevent_ledger_entry_mutation()
      RETURNS TRIGGER AS $$
      BEGIN
        IF TG_OP = 'DELETE'
           AND current_setting('app.allow_superadmin_ledger_delete', true) = 'true' THEN
          RETURN OLD;
        END IF;
        RAISE EXCEPTION 'Ledger entries are strictly immutable. Create a reversal or adjustment transaction instead.';
      END;
      $$ LANGUAGE plpgsql;
    `);

    await client.query(`
      CREATE OR REPLACE FUNCTION public.protect_ledger_transaction_mutation()
      RETURNS TRIGGER AS $$
      BEGIN
        IF TG_OP = 'DELETE' THEN
          IF current_setting('app.allow_superadmin_ledger_delete', true) = 'true' THEN
            RETURN OLD;
          END IF;
          RAISE EXCEPTION 'Ledger transactions cannot be deleted.';
        END IF;
        IF OLD.reference_id <> NEW.reference_id
           OR OLD.transaction_type <> NEW.transaction_type
           OR OLD.currency <> NEW.currency
           OR OLD.amount <> NEW.amount
           OR OLD.user_id IS DISTINCT FROM NEW.user_id THEN
          RAISE EXCEPTION 'Ledger transaction core fields are immutable; only status transition to reversed is allowed.';
        END IF;
        IF OLD.status = 'reversed' AND NEW.status <> 'reversed' THEN
          RAISE EXCEPTION 'Reversed ledger transaction cannot be un-reversed.';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);
  }

  ledgerDeleteTriggerBootstrapped = true;
}

/**
 * Super Admin authorized deletion of a ledger transaction and its double-entry legs.
 * Syncs affected user wallet balances, unlinks nullable references, and leaves normal
 * immutability triggers strictly enforced outside this transaction.
 */
export async function deleteLedgerTransaction(
  client: PoolClient,
  input: {
    transactionId: string;
    adminUserId: string;
    reason: string;
  }
): Promise<{
  deleted: true;
  transactionId: string;
  referenceId: string;
  transactionType: string;
  amount: string;
  userId: string | null;
  entriesDeleted: number;
  walletClamped: boolean;
}> {
  await ensureLedgerDeleteTriggerSupport(client);

  const origRes = await client.query<{
    id: string;
    reference_id: string;
    user_id: string | null;
    currency: string;
    amount: string;
    status: string;
    transaction_type: string;
  }>(
    `SELECT id, reference_id, user_id, currency, amount::text, status, transaction_type
     FROM public.ledger_transactions
     WHERE id = $1
     FOR UPDATE`,
    [input.transactionId]
  );

  const orig = origRes.rows[0];
  if (!orig) {
    throw new AppError("Ledger transaction not found.", 404, "TX_NOT_FOUND");
  }

  // Block if another reversal transaction still points to this transaction
  const childRev = await client.query<{ id: string; reference_id: string }>(
    `SELECT id, reference_id FROM public.ledger_transactions WHERE reversal_of_transaction_id = $1 LIMIT 1`,
    [orig.id]
  );
  if (childRev.rows[0]) {
    throw new AppError(
      `Delete the linked reversal transaction (${childRev.rows[0].reference_id}) first before deleting this record.`,
      409,
      "LINKED_REVERSAL_EXISTS"
    );
  }

  // Block if referenced by NOT NULL or immutable child audit tables
  const distRef = await client.query(
    `SELECT 1 FROM public.distributions WHERE ledger_transaction_id = $1 LIMIT 1`,
    [orig.id]
  );
  if (distRef.rowCount && distRef.rowCount > 0) {
    throw new AppError(
      "Cannot delete a ledger transaction linked to a posted investment distribution payout.",
      409,
      "LINKED_DISTRIBUTION_EXISTS"
    );
  }

  const hasApprovalTable = await client.query<{ exists: boolean }>(
    `SELECT (to_regclass('public.referral_reward_approvals') IS NOT NULL) AS exists`
  );
  if (hasApprovalTable.rows[0]?.exists) {
    const apprRef = await client.query(
      `SELECT 1 FROM public.referral_reward_approvals WHERE ledger_transaction_id = $1 LIMIT 1`,
      [orig.id]
    );
    if (apprRef.rowCount && apprRef.rowCount > 0) {
      throw new AppError(
        "Cannot delete a ledger transaction locked by an immutable referral reward approval record.",
        409,
        "LINKED_REFERRAL_APPROVAL_EXISTS"
      );
    }
  }

  // Fetch all legs before deleting so we can sync affected user wallet balances cleanly
  const entriesRes = await client.query<{
    account_id: string;
    user_id: string | null;
    entry_type: "DEBIT" | "CREDIT";
    amount: string;
    account_category: LedgerAccountCategory;
  }>(
    `SELECT le.account_id, le.user_id, le.entry_type, le.amount::text, la.account_category
     FROM public.ledger_entries le
     JOIN public.ledger_accounts la ON la.id = le.account_id
     WHERE le.transaction_id = $1`,
    [orig.id]
  );

  // Safely unlink nullable FKs pointing to this ledger transaction
  await client.query(
    `UPDATE public.crypto_deposits SET ledger_transaction_id = NULL WHERE ledger_transaction_id = $1`,
    [orig.id]
  );
  await client.query(
    `UPDATE public.crypto_withdrawals
     SET hold_ledger_transaction_id = CASE WHEN hold_ledger_transaction_id = $1 THEN NULL ELSE hold_ledger_transaction_id END,
         settlement_ledger_transaction_id = CASE WHEN settlement_ledger_transaction_id = $1 THEN NULL ELSE settlement_ledger_transaction_id END
     WHERE hold_ledger_transaction_id = $1 OR settlement_ledger_transaction_id = $1`,
    [orig.id]
  );
  await client.query(
    `UPDATE public.investment_applications SET ledger_transaction_id = NULL WHERE ledger_transaction_id = $1`,
    [orig.id]
  );
  await client.query(
    `UPDATE public.referral_rewards SET ledger_transaction_id = NULL WHERE ledger_transaction_id = $1`,
    [orig.id]
  );

  const optionalTables = await client.query<{
    has_dep_sessions: boolean;
    has_dep_reqs: boolean;
  }>(
    `SELECT
       (to_regclass('public.deposit_sessions') IS NOT NULL) AS has_dep_sessions,
       (to_regclass('public.crypto_deposit_requests') IS NOT NULL) AS has_dep_reqs`
  );
  if (optionalTables.rows[0]?.has_dep_sessions) {
    await client.query(
      `UPDATE public.deposit_sessions SET ledger_transaction_id = NULL WHERE ledger_transaction_id = $1`,
      [orig.id]
    );
  }
  if (optionalTables.rows[0]?.has_dep_reqs) {
    await client.query(
      `UPDATE public.crypto_deposit_requests SET ledger_transaction_id = NULL WHERE ledger_transaction_id = $1`,
      [orig.id]
    );
  }

  // Undo wallet snapshot effect of the deleted transaction's user liability legs
  // (clamping safely at 0 if the user already spent/withdrew those test funds)
  let walletClamped = false;
  for (const leg of entriesRes.rows) {
    if (!leg.user_id) continue;
    const delta = leg.entry_type === "CREDIT" ? d(leg.amount).negated() : d(leg.amount);
    const col =
      leg.account_category === "user_available"
        ? "available_balance"
        : leg.account_category === "user_pending"
        ? "pending_balance"
        : leg.account_category === "user_restricted"
        ? "restricted_balance"
        : leg.account_category === "user_invested_principal"
        ? "invested_balance"
        : leg.account_category === "user_roi_wallet"
        ? "roi_balance"
        : leg.account_category === "user_referral_available"
        ? "referral_balance"
        : null;
    if (!col) continue;

    const wRes = await client.query<{ id: string; bal: string }>(
      `SELECT id, ${col}::text AS bal FROM public.wallets WHERE user_id = $1 AND currency = $2 FOR UPDATE`,
      [leg.user_id, orig.currency]
    );
    const w = wRes.rows[0];
    if (!w) continue;

    const rawNext = add(w.bal, delta);
    const clampedNext = lt(rawNext, 0) ? zero() : rawNext;
    if (lt(rawNext, 0)) {
      walletClamped = true;
    }

    await client.query(`UPDATE public.wallets SET ${col} = $1 WHERE id = $2`, [
      toDbNumeric(clampedNext, 18),
      w.id,
    ]);
  }

  // Enable transaction-local Super Admin delete guard ONLY for these two DELETE statements
  await client.query(`SELECT set_config('app.allow_superadmin_ledger_delete', 'true', true)`);
  let entriesDeleted = 0;
  try {
    const delEntries = await client.query(
      `DELETE FROM public.ledger_entries WHERE transaction_id = $1`,
      [orig.id]
    );
    entriesDeleted = delEntries.rowCount ?? 0;

    await client.query(`DELETE FROM public.ledger_transactions WHERE id = $1`, [orig.id]);
  } finally {
    await client.query(`SELECT set_config('app.allow_superadmin_ledger_delete', 'false', true)`);
  }

  return {
    deleted: true,
    transactionId: orig.id,
    referenceId: orig.reference_id,
    transactionType: orig.transaction_type,
    amount: orig.amount,
    userId: orig.user_id,
    entriesDeleted,
    walletClamped,
  };
}

/**
 * Verifies global double-entry accounting invariants and wallet-vs-ledger parity.
 */
export async function runLedgerReconciliation(
  client: PoolClient,
  initiatedBy?: string | null
) {
  // 1. Global debits vs credits invariant
  const globalRes = await client.query<{
    total_debits: string;
    total_credits: string;
  }>(
    `SELECT
      COALESCE(SUM(CASE WHEN entry_type = 'DEBIT' THEN amount ELSE 0 END), 0)::text AS total_debits,
      COALESCE(SUM(CASE WHEN entry_type = 'CREDIT' THEN amount ELSE 0 END), 0)::text AS total_credits
     FROM public.ledger_entries
     WHERE currency = 'USDT'`
  );

  const totalDebits = d(globalRes.rows[0]?.total_debits ?? "0");
  const totalCredits = d(globalRes.rows[0]?.total_credits ?? "0");
  const ledgerVariance = sub(totalDebits, totalCredits);

  await client.query(
    `INSERT INTO public.reconciliation_records (
      run_type, currency, status, expected_total, actual_total, variance, details, initiated_by
    ) VALUES ('ledger_balance_invariant', 'USDT', $1, $2, $3, $4, $5::jsonb, $6)`,
    [
      eq(ledgerVariance, 0) ? "matched" : "discrepancy_detected",
      toDbNumeric(totalDebits, 18),
      toDbNumeric(totalCredits, 18),
      toDbNumeric(ledgerVariance, 18),
      JSON.stringify({ check: "SUM(DEBIT) == SUM(CREDIT)" }),
      initiatedBy ?? null,
    ]
  );

  // 2. Wallet snapshot vs Ledger entries parity across all users
  const mismatchesRes = await client.query<{
    user_id: string;
    wallet_total: string;
    ledger_total: string;
  }>(
    `WITH wallet_sums AS (
      SELECT user_id,
             (available_balance + pending_balance + restricted_balance + invested_balance + roi_balance + referral_balance) AS wallet_total
      FROM public.wallets WHERE currency = 'USDT'
    ),
    ledger_sums AS (
      SELECT la.user_id,
             COALESCE(SUM(CASE WHEN le.entry_type = 'CREDIT' THEN le.amount ELSE -le.amount END), 0) AS ledger_total
      FROM public.ledger_accounts la
      LEFT JOIN public.ledger_entries le ON le.account_id = la.id
      WHERE la.user_id IS NOT NULL
        AND la.account_category IN ('user_available', 'user_pending', 'user_restricted', 'user_invested_principal', 'user_roi_wallet', 'user_referral_available')
        AND la.currency = 'USDT'
      GROUP BY la.user_id
    )
    SELECT w.user_id, w.wallet_total::text, COALESCE(l.ledger_total, 0)::text AS ledger_total
    FROM wallet_sums w
    LEFT JOIN ledger_sums l ON l.user_id = w.user_id
    WHERE w.wallet_total <> COALESCE(l.ledger_total, 0)`
  );

  const walletSumTotalRes = await client.query<{
    wallet_sum: string;
    ledger_sum: string;
  }>(
    `SELECT
      COALESCE((SELECT SUM(available_balance + pending_balance + restricted_balance + invested_balance + roi_balance + referral_balance) FROM public.wallets WHERE currency = 'USDT'), 0)::text AS wallet_sum,
      COALESCE((
        SELECT SUM(CASE WHEN le.entry_type = 'CREDIT' THEN le.amount ELSE -le.amount END)
        FROM public.ledger_entries le
        JOIN public.ledger_accounts la ON la.id = le.account_id
        WHERE la.user_id IS NOT NULL
          AND la.account_category IN ('user_available', 'user_pending', 'user_restricted', 'user_invested_principal', 'user_roi_wallet', 'user_referral_available')
          AND la.currency = 'USDT'
      ), 0)::text AS ledger_sum`
  );

  const expectedWallet = d(walletSumTotalRes.rows[0]?.ledger_sum ?? "0");
  const actualWallet = d(walletSumTotalRes.rows[0]?.wallet_sum ?? "0");
  const walletVariance = sub(actualWallet, expectedWallet);

  const walletMatched = mismatchesRes.rows.length === 0 && eq(walletVariance, 0);

  await client.query(
    `INSERT INTO public.reconciliation_records (
      run_type, currency, status, expected_total, actual_total, variance, details, initiated_by
    ) VALUES ('wallet_vs_ledger', 'USDT', $1, $2, $3, $4, $5::jsonb, $6)`,
    [
      walletMatched ? "matched" : "discrepancy_detected",
      toDbNumeric(expectedWallet, 18),
      toDbNumeric(actualWallet, 18),
      toDbNumeric(walletVariance, 18),
      JSON.stringify({ mismatchedUsers: mismatchesRes.rows }),
      initiatedBy ?? null,
    ]
  );

  return {
    ledgerInvariantMatched: eq(ledgerVariance, 0),
    totalDebits: totalDebits.toString(),
    totalCredits: totalCredits.toString(),
    walletParityMatched: walletMatched,
    mismatchedUsers: mismatchesRes.rows,
  };
}

export async function assertPoolHasSufficientFunds(
  client: PoolClient,
  poolCategory: "platform_yield_funding_pool" | "platform_referral_funding_pool",
  requiredAmount: string | Decimal
): Promise<{ accountId: string; availablePoolBalance: Decimal }> {
  const accountId = await getSystemLedgerAccountId(client, poolCategory);
  const balance = await getLedgerAccountBalance(client, accountId);
  if (!gte(balance, requiredAmount)) {
    throw new AppError(
      `Insufficient verified external funding balance in ${poolCategory}. Available: ${balance.toString()} USDT, Required: ${d(requiredAmount).toString()} USDT. Principal recycling is prohibited.`,
      409,
      "INSUFFICIENT_VERIFIED_FUNDING_POOL"
    );
  }
  return { accountId, availablePoolBalance: balance };
}
