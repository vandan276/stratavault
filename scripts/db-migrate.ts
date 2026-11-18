import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";

function loadEnvFileIfExists(filePath: string) {
  if (fs.existsSync(filePath)) {
    const content = fs.readFileSync(filePath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eqIdx = line.indexOf("=");
      if (eqIdx === -1) continue;
      const key = line.slice(0, eqIdx).trim();
      const val = line.slice(eqIdx + 1).trim();
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  }
}

async function main() {
  const root = process.cwd();
  loadEnvFileIfExists(path.join(root, ".env.local"));
  loadEnvFileIfExists(path.join(root, ".env"));

  const adminUrl =
    process.env.DATABASE_ADMIN_URL || process.env.DATABASE_URL;
  if (!adminUrl) {
    throw new Error("DATABASE_ADMIN_URL or DATABASE_URL must be set.");
  }

  const pool = new Pool({ connectionString: adminUrl });
  const client = await pool.connect();

  try {
    console.log("[migrate] Connected to PostgreSQL...");

    // Run local PG bootstrap if not already in Supabase Cloud
    const authSchemaCheck = await client.query(
      `SELECT 1 FROM information_schema.schemata WHERE schema_name = 'auth'`
    );
    const bootstrapPath = path.join(root, "scripts", "local-pg-bootstrap.sql");
    if (authSchemaCheck.rowCount === 0 && fs.existsSync(bootstrapPath)) {
      console.log("[migrate] Applying local PostgreSQL RLS & auth bootstrap...");
      const bootstrapSql = fs.readFileSync(bootstrapPath, "utf8");
      await client.query(bootstrapSql);
    }

    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const migrationsDir = path.join(root, "supabase", "migrations");
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const existing = await client.query(
        `SELECT 1 FROM public.schema_migrations WHERE filename = $1`,
        [file]
      );
      if (existing.rowCount && existing.rowCount > 0) {
        console.log(`[migrate] Skipping already applied: ${file}`);
        continue;
      }

      console.log(`[migrate] Applying ${file}...`);
      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          `INSERT INTO public.schema_migrations (filename) VALUES ($1)`,
          [file]
        );
        await client.query("COMMIT");
        console.log(`[migrate] Applied ${file}`);
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }

    console.log("[migrate] All migrations complete.");
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("[migrate] Migration failed:", err);
  process.exit(1);
});
