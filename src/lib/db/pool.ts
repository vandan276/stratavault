import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from "pg";
import { getEnv } from "@/lib/env";

declare global {
  var __stratavaultPgPool: Pool | undefined;
}

export function getPool(): Pool {
  if (!globalThis.__stratavaultPgPool) {
    const env = getEnv();
    globalThis.__stratavaultPgPool = new Pool({
      connectionString: env.DATABASE_URL,
      max: process.env.VERCEL ? 5 : 20,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 10000,
    });
  }
  return globalThis.__stratavaultPgPool;
}

export interface DbContextOptions {
  userId?: string | null;
  role?: string;
  isSystem?: boolean;
}

/**
 * Executes a callback inside a PostgreSQL transaction with transaction-local
 * RLS session variables (`app.current_user_id`, `app.current_role`, `app.is_system`).
 * Every query inside `fn` runs with strict database-level RLS enforcement.
 */
export async function withDbContext<T>(
  ctx: DbContextOptions,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `SELECT
        set_config('app.current_user_id', $1, true),
        set_config('app.current_role', $2, true),
        set_config('app.is_system', $3, true)`,
      [ctx.userId ?? "", ctx.role ?? "anon", ctx.isSystem ? "true" : "false"]
    );
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Ignore rollback errors after failed connection/query
    }
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Runs a transaction scoped strictly to an authenticated user (RLS enforced).
 */
export async function withUserContext<T>(
  userId: string,
  role: string,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  return withDbContext({ userId, role, isSystem: false }, fn);
}

/**
 * Runs a transaction in trusted server-side system mode (e.g., auth login,
 * registration, ledger posting, blockchain background worker).
 */
export async function withSystemContext<T>(
  fn: (client: PoolClient) => Promise<T>,
  actorUserId?: string | null
): Promise<T> {
  return withDbContext(
    { userId: actorUserId ?? null, role: "system", isSystem: true },
    fn
  );
}

/**
 * Runs a read-only or public query without user credentials (anonymous RLS).
 */
export async function withPublicContext<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  return withDbContext({ userId: null, role: "anon", isSystem: false }, fn);
}

export async function queryOne<T extends QueryResultRow>(
  client: PoolClient,
  sql: string,
  params: unknown[] = []
): Promise<T | null> {
  const res: QueryResult<T> = await client.query<T>(sql, params);
  return res.rows[0] ?? null;
}

export async function queryAll<T extends QueryResultRow>(
  client: PoolClient,
  sql: string,
  params: unknown[] = []
): Promise<T[]> {
  const res: QueryResult<T> = await client.query<T>(sql, params);
  return res.rows;
}

export async function closePool(): Promise<void> {
  if (globalThis.__stratavaultPgPool) {
    await globalThis.__stratavaultPgPool.end();
    globalThis.__stratavaultPgPool = undefined;
  }
}
