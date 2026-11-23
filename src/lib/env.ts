import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_NAME: z.string().default("Royalty 7"),
  NEXT_PUBLIC_APP_URL: z.string().default("http://localhost:3000"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DATABASE_ADMIN_URL: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_URL: z.string().optional().default(""),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional().default(""),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional().default(""),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters"),
  ENCRYPTION_MASTER_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, "ENCRYPTION_MASTER_KEY must be a 64-char hex string (32 bytes)"),
  MFA_ISSUER: z.string().default("Royalty 7"),
  CSRF_ALLOWED_ORIGINS: z.string().default("http://localhost:3000"),
  STORAGE_PROVIDER: z.enum(["local_encrypted", "supabase"]).default("local_encrypted"),
  LOCAL_STORAGE_DIR: z.string().default("./storage"),
  BSC_RPC_URL: z.string().default("https://bsc-dataseed.binance.org"),
  BSC_RPC_FALLBACK_URL: z.string().optional().default("https://bsc-dataseed1.defibit.io"),
  BSC_RPC_FALLBACK_URLS: z
    .string()
    .optional()
    .default(
      "https://bsc.drpc.org,https://rpc.ankr.com/bsc,https://bsc-dataseed1.defibit.io,https://bsc-dataseed.binance.org"
    ),
  BSCSCAN_API_KEY: z.string().optional().default(""),
  BSC_CHAIN_ID: z.coerce.number().int().positive().default(56),
  BSC_REQUIRED_CONFIRMATIONS: z.coerce.number().int().positive().default(15),
  USDT_BEP20_CONTRACT: z
    .string()
    .default("0x55d398326f99059fF775485246999027B3197955"),
  TREASURY_DEPOSIT_ADDRESS_BEP20: z.string().optional().default(""),
  HD_XPUB_BEP20: z.string().optional().default(""),
  HD_WALLET_MNEMONIC: z.string().optional().default(""),
  MASTER_SWEEP_WALLET_ADDRESS: z.string().optional().default(""),
  MASTER_WALLET_PRIVATE_KEY: z.string().optional().default(""),
  HOT_GAS_WALLET_PRIVATE_KEY: z.string().optional().default(""),
  BEP20_SWEEP_MIN_BNB_THRESHOLD: z.string().optional().default("0.0006"),
  BEP20_DEPOSIT_SESSION_MINUTES: z.coerce.number().int().positive().default(10),
  BEP20_AUTO_SWEEP_ENABLED: z
    .string()
    .optional()
    .default("true")
    .transform((v) => v.toLowerCase() !== "false"),
  BEP20_AUTO_WITHDRAWAL_ENABLED: z
    .string()
    .optional()
    .default("true")
    .transform((v) => v.toLowerCase() !== "false"),
  TRON_RPC_URL: z.string().default("https://api.trongrid.io"),
  TRON_RPC_FALLBACK_URL: z.string().optional().default(""),
  TRON_API_KEY: z.string().optional().default(""),
  TRON_REQUIRED_CONFIRMATIONS: z.coerce.number().int().positive().default(19),
  USDT_TRC20_CONTRACT: z.string().default("TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t"),
  TREASURY_DEPOSIT_ADDRESS_TRC20: z.string().optional().default(""),
  HD_XPUB_TRC20: z.string().optional().default(""),
  CRON_SECRET: z.string().optional().default(""),
  DEPOSIT_REQUEST_EXPIRY_MINUTES: z.coerce.number().int().positive().default(1440),
  PAYOUT_PROVIDER: z.enum(["unconfigured", "external_kms_webhook"]).default("unconfigured"),
  PAYOUT_WEBHOOK_URL: z.string().optional().default(""),
  PAYOUT_WEBHOOK_SECRET: z.string().optional().default(""),
  RESEND_API_KEY: z.string().optional().default(""),
  EMAIL_FROM: z.string().optional().default(""),
  SMTP_HOST: z.string().optional().default(""),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional().default(""),
  SMTP_PASS: z.string().optional().default(""),
  SMTP_FROM: z.string().default("Royalty 7 <noreply@royalty7.online>"),
  BLOCKCHAIN_WEBHOOK_SECRET: z.string().optional().default(""),
  WORKER_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(15000),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  cachedEnv = parsed.data;
  return cachedEnv;
}

export function resetEnvCacheForTesting(): void {
  cachedEnv = null;
}

export function isSupabaseConfigured(): boolean {
  const env = getEnv();
  return Boolean(
    env.NEXT_PUBLIC_SUPABASE_URL &&
      env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
      env.SUPABASE_SERVICE_ROLE_KEY
  );
}
