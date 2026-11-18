# StrataVault — Production Preparation & Operational Runbook

## 1. Required Configuration & Missing External Credentials

Before enabling live client funds or production offerings, configure the following environment secrets (never committed to Git):

| Variable | Purpose | Status / Notes |
|---|---|---|
| `DATABASE_URL` | Non-superuser PostgreSQL runtime role (`stratavault_app`) enforcing RLS | Required in all environments |
| `DATABASE_ADMIN_URL` | Migration & backup role | Used only by `db:migrate`, `db:seed`, `backup-db.sh` |
| `SESSION_SECRET` | 32+ byte HMAC-SHA256 session cookie signing key | Generate via `openssl rand -hex 32` |
| `ENCRYPTION_MASTER_KEY` | 64-char hex (32-byte) AES-256-GCM key for TOTP secrets & KYC PII/files | Generate via `openssl rand -hex 32` |
| `TREASURY_DEPOSIT_ADDRESS_BEP20` | Verified institutional custody deposit address on BNB Smart Chain | Empty by default; deposits reject until configured |
| `TREASURY_DEPOSIT_ADDRESS_TRC20` | Verified institutional custody deposit address on TRON | Empty by default; deposits reject until configured |
| `BSC_RPC_URL` / `TRON_RPC_URL` / `TRON_API_KEY` | Dedicated high-availability RPC endpoints (QuickNode/Alchemy/TronGrid Pro) | Defaults to public RPCs for read-only verification |
| `PAYOUT_PROVIDER` / `PAYOUT_WEBHOOK_URL` / `PAYOUT_WEBHOOK_SECRET` | External HSM/KMS signer service for withdrawal settlement | Defaults to `unconfigured`; private keys never touch app DB/code |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Transactional email delivery for verification, resets & alerts | Optional; in-app notifications remain active without SMTP |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Optional Supabase Cloud Auth & Storage integration | Optional; local PG + AES-encrypted storage active out of box |

---

## 2. Database Deployment & Supabase Migration

Apply sequential migrations and compliance-safe defaults:

```bash
pnpm db:migrate
pnpm db:seed
```

To bootstrap a Super Admin account securely in a fresh environment without hardcoding credentials in source files:

```bash
SEED_SUPER_ADMIN_EMAIL=admin@yourdomain.com SEED_SUPER_ADMIN_PASSWORD='Strong!Password123' pnpm db:seed
```

---

## 3. Background Workers & Monitoring

Run the blockchain deposit verification & confirmation polling worker as a managed process (systemd / PM2 / Kubernetes worker):

```bash
pnpm worker:blockchain
# Single-cycle verification execution:
pnpm worker:blockchain -- --once
```

Health & readiness probe endpoint:
- `GET /api/health` returns `200 OK` with live PostgreSQL connection status and Supabase configuration flag.

---

## 4. Automated Backups & Ledger Reconciliation

1. Schedule daily automated compressed backups via cron or platform scheduler:
   ```bash
   chmod +x scripts/backup-db.sh
   DATABASE_ADMIN_URL="$DATABASE_ADMIN_URL" ./scripts/backup-db.sh /var/backups/stratavault
   ```
2. Run financial ledger invariant & wallet parity checks via Super Admin (`/admin/financial` -> *Run Automated Reconciliation*), verifying `SUM(DEBIT) == SUM(CREDIT)` and `wallets == ledger_entries`.

---

## 5. Compliance Activation Checklist

- [ ] Licensed legal opinion obtained and recorded for each investment product (`legal_approved = TRUE`, `legal_approval_ref`).
- [ ] Financial sustainability audit & external yield funding pool attested (`financial_approved = TRUE`, `funding_model_approved = TRUE`).
- [ ] Referral levels reviewed (`referral_levels`) — remains inactive by default (`is_active = FALSE`) until legal and revenue-funding attestations are recorded.
- [ ] Domain, TLS/SSL termination (HSTS enforced via `next.config.ts`), and `CSRF_ALLOWED_ORIGINS` locked to production origin.
