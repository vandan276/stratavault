import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, withSystemContext } from "@/lib/db/pool";
import { toCsvCell } from "@/lib/reports/csv";
import { getUserPayoutHistory, listUserPayouts } from "@/lib/reports/user-payouts";

const envPath = path.join(process.cwd(), ".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !(m[1]! in process.env)) process.env[m[1]!] = m[2]!.trim().replace(/^["']|["']$/g, "");
  }
}

class Rollback extends Error {}

/** Runs the callback in a transaction that is always rolled back. */
async function inRollback(fn: (client: PoolClient) => Promise<void>) {
  await withSystemContext(async (client) => {
    await fn(client);
    throw new Rollback();
  }).catch((err) => {
    if (!(err instanceof Rollback)) throw err;
  });
}

async function insertId(client: PoolClient, sql: string, params: unknown[]): Promise<string> {
  return (await client.query<{ id: string }>(`${sql} RETURNING id`, params)).rows[0]!.id;
}

async function addUser(client: PoolClient, tag: string) {
  const userId = await insertId(
    client,
    `INSERT INTO public.users (email, password_hash) VALUES ($1, 'x')`,
    [`${tag}@example.test`]
  );
  await client.query(
    `INSERT INTO public.user_profiles (user_id, full_name, phone_number, country_code)
     VALUES ($1, $2, '+10000000000', 'US')`,
    [userId, `Payout ${tag}`]
  );
  return userId;
}

async function addWithdrawal(
  client: PoolClient,
  userId: string,
  amount: number,
  status: string,
  wallet: string
) {
  await client.query(
    `INSERT INTO public.crypto_withdrawals
       (user_id, network, amount, net_amount, destination_address, mfa_verified_at, status, source_wallet)
     VALUES ($1, 'BEP20', $2, $2, '0x0000000000000000000000000000000000000001', NOW(), $3, $4)`,
    [userId, amount, status, wallet]
  );
}

async function addInterest(client: PoolClient, userId: string, amounts: [number, string][]) {
  const productId = await insertId(
    client,
    `INSERT INTO public.investment_products
       (code, name, description, minimum_investment, maximum_investment, duration_days,
        distribution_frequency, proposed_rate_percent, approved_return_methodology,
        risk_classification, principal_repayment_policy, funding_source_policy,
        disclosure_document_title, disclosure_document_text)
     VALUES ($1, 'Test plan', 'd', 10, 100, 5, 'daily', 1, 'm', 'high', 'at_maturity', 'p', 't', 't')`,
    [`T-${randomUUID()}`]
  );
  const appId = await insertId(
    client,
    `INSERT INTO public.investment_applications
       (user_id, product_id, amount, disclosure_accepted, jurisdiction_code)
     VALUES ($1, $2, 100, TRUE, 'US')`,
    [userId, productId]
  );
  const positionId = await insertId(
    client,
    `INSERT INTO public.investment_positions
       (application_id, user_id, product_id, principal_amount, approved_rate_percent, maturity_at)
     VALUES ($1, $2, $3, 100, 1, NOW())`,
    [appId, userId, productId]
  );
  const accountId = (
    await client.query<{ id: string }>(`SELECT id FROM public.ledger_accounts WHERE is_system LIMIT 1`)
  ).rows[0]!.id;
  for (const [amount, ledgerStatus] of amounts) {
    const txId = await insertId(
      client,
      `INSERT INTO public.ledger_transactions (reference_id, transaction_type, amount, description, status)
       VALUES ($1, 'distribution_payout', $2, 'test', $3)`,
      [`T:${randomUUID()}`, amount, ledgerStatus]
    );
    await client.query(
      `INSERT INTO public.distributions
         (position_id, user_id, amount, funding_source_account_id, funding_source_reference,
          status, ledger_transaction_id)
       VALUES ($1, $2, $3, $4, 'test', 'posted', $5)`,
      [positionId, userId, amount, accountId, txId]
    );
  }
}

describe("Super Admin user payouts", () => {
  afterAll(async () => {
    await closePool();
  });

  it("totals withdrawals and interest per user without double counting", async () => {
    await inRollback(async (client) => {
      const tag = `payout-${randomUUID()}`;
      const userId = await addUser(client, tag);
      await addWithdrawal(client, userId, 40, "Completed", "roi");
      await addWithdrawal(client, userId, 25, "Completed", "referral");
      await addWithdrawal(client, userId, 10, "Pending", "roi");
      await addWithdrawal(client, userId, 20, "Approved", "roi");
      await addWithdrawal(client, userId, 500, "Rejected", "roi");
      await addWithdrawal(client, userId, 700, "Failed", "roi");
      await addInterest(client, userId, [
        [3, "posted"],
        [4.5, "posted"],
        [900, "reversed"],
      ]);

      const { rows, totals } = await listUserPayouts(client, { query: tag });
      expect(rows).toHaveLength(1);
      const row = rows[0]!;
      expect(Number(row.withdrawn)).toBe(65);
      expect(Number(row.withdrawn_interest)).toBe(40);
      expect(Number(row.withdrawn_referral)).toBe(25);
      expect(row.withdrawal_count).toBe(2);
      expect(Number(row.pending)).toBe(30);
      expect(Number(row.interest)).toBe(7.5);
      expect(row.interest_payments).toBe(2);
      expect(totals.users).toBe(1);
      expect(Number(totals.withdrawn)).toBe(65);
      expect(Number(totals.interest)).toBe(7.5);

      const history = await getUserPayoutHistory(client, userId);
      expect(history.withdrawals).toHaveLength(6);
      expect(history.interest).toHaveLength(3);
      expect(history.interest.filter((i) => i.reversed)).toHaveLength(1);
    });
  });

  it("filters users and treats search wildcards as plain text", async () => {
    await inRollback(async (client) => {
      const tag = `payout-${randomUUID()}`;
      const paid = await addUser(client, `${tag}-paid`);
      const waiting = await addUser(client, `${tag}-waiting`);
      await addUser(client, `${tag}-idle`);
      await addWithdrawal(client, paid, 15, "Completed", "roi");
      await addWithdrawal(client, waiting, 15, "Pending", "roi");

      const ids = async (filter: "all" | "withdrawn" | "pending" | "interest") =>
        (await listUserPayouts(client, { query: tag, filter })).rows.map((r) => r.user_id).sort();
      expect(await ids("all")).toEqual([paid, waiting].sort());
      expect(await ids("withdrawn")).toEqual([paid]);
      expect(await ids("pending")).toEqual([waiting]);
      expect(await ids("interest")).toEqual([]);

      const wildcard = await listUserPayouts(client, { query: `${tag.slice(0, 20)}%paid` });
      expect(wildcard.rows).toHaveLength(0);
    });
  });

  it("neutralises spreadsheet formulas in exported names", () => {
    expect(toCsvCell("=HYPERLINK(1)")).toBe(`"'=HYPERLINK(1)"`);
    expect(toCsvCell('A "B"')).toBe('"A ""B"""');
  });
});
