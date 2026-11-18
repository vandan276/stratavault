# StrataVault — System & Implementation Architecture

## 1. Executive Summary

StrataVault is an institutional-grade cryptocurrency investment management, double-entry accounting, custody operations, and compliance administration platform. It is architected with strict separation between:
- **Presentation & Edge Layer**: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4 dual-theme design system (Light White + Dark Navy toggle via `ThemeProvider` & semantic CSS variables), Space Grotesk / Plus Jakarta Sans / IBM Plex Mono typography, Shadcn UI primitives, Recharts.
- **Application & API Layer**: Next.js Route Handlers & Server Actions with Zod schema validation, CSRF/origin checks, sliding-window rate limiting, and RBAC enforcement.
- **Core Financial & Compliance Domain Services**:
  - `src/lib/math/decimal.ts` — Fixed-precision decimal arithmetic (`decimal.js`) with zero JavaScript floating-point operations for monetary values.
  - `src/lib/ledger/` — Immutable double-entry accounting engine backed by PostgreSQL deferred balance triggers and idempotency keys.
  - `src/lib/auth/` — Argon2id/scrypt hashing, opaque HTTP-only session tokens stored hashed in `user_sessions`, RFC 6238 TOTP MFA, brute-force account lockout, device/login audit trail, and optional Supabase Auth adapter.
  - `src/lib/investments/` — Configurable product governance engine where unapproved concepts (including the 7% daily / 20-day / $10 draft concept) remain strictly `draft` and inactive until dual legal, financial, and external-funding-source approvals are recorded.
  - `src/lib/blockchain/` — Independent BEP20 (BNB Smart Chain) and TRC20 (Tron) verification adapters (`ethers` JSON-RPC + TronGrid REST), token contract verification, confirmation tracking, under/overpayment detection, wrong-network detection, and payout interface (private keys never stored in source code or ordinary DB rows).
  - `src/lib/referrals/` — 7-level network governance engine (5%, 3%, 2%, 1%, 1%, 0.50%, 0.50% seeded strictly inactive), independent funding-source verification, anti-recruitment/anti-principal-sourcing rules, and privacy-scoped 7-level tree queries.
  - `src/lib/compliance/` — Jurisdiction screening, KYC workflow, sanctions list matching, withdrawal cooling-off & address allowlisting, AML risk alerts, and immutable audit logging.
- **Database & Storage Layer**:
  - PostgreSQL 16 (32 normalized tables) with `NUMERIC(36, 18)` monetary columns, UUID primary keys, immutable ledger triggers, and Row Level Security (RLS) policies in `supabase/migrations/`.
  - Local PostgreSQL runtime executes inside per-request transaction contexts (`withDbContext`) setting `app.current_user_id` and `app.current_role` via a non-superuser role (`stratavault_app`) so PostgreSQL RLS policies are strictly enforced at the engine level in both local and Supabase Cloud deployments.
  - Encrypted/authenticated private storage adapter supporting Supabase Storage buckets (`kyc-documents`) when Supabase credentials are configured and access-controlled server storage fallback locally.

---

## 2. Bounded Contexts & Directory Layout

```text
/
├── docs/                           # Architecture, roadmap, compliance, operations docs
├── supabase/
│   ├── config.toml                 # Supabase project config
│   └── migrations/                 # Sequential PostgreSQL + RLS migrations (32 tables)
├── scripts/
│   ├── db-migrate.ts               # Migration runner for local PostgreSQL / Supabase
│   ├── db-seed.ts                  # Idempotent compliance-safe seed (roles, permissions, draft concepts)
│   └── worker-blockchain.ts        # Background blockchain deposit & confirmation monitor worker
├── src/
│   ├── app/
│   │   ├── (public)/               # 13 public pages (landing, legal, auth flows)
│   │   ├── dashboard/              # Authenticated user portal (overview, wallet, deposit, withdraw, investments, referrals, transactions, profile, notifications)
│   │   ├── admin/                  # Super Admin portal (RBAC-protected 9 modules)
│   │   └── api/                    # RESTful & RPC endpoints (auth, kyc, wallet, deposits, withdrawals, investments, referrals, admin, webhooks, health)
│   ├── components/
│   │   ├── ui/                     # Shadcn-style dark fintech design primitives
│   │   ├── layout/                 # Public navbar/footer, dashboard shell, admin shell
│   │   └── charts/                 # Recharts financial visualizations
│   └── lib/
│       ├── db/                     # PG pool, RLS transaction wrapper, Supabase client adapter
│       ├── math/                   # Decimal arithmetic & currency formatting
│       ├── auth/                   # Password hashing, sessions, TOTP 2FA, RBAC, lockout
│       ├── ledger/                 # Double-entry accounting engine & reconciliation
│       ├── investments/            # Product governance, applications, schedules, distributions
│       ├── blockchain/             # BEP20 & TRC20 RPC clients, deposit scanner, payout interface
│       ├── referrals/              # 7-level tree builder, eligibility & reward engine
│       ├── compliance/             # KYC, sanctions, limits, risk scoring, audit logs
│       ├── notifications/          # In-app + SMTP/email provider interface
│       └── security/               # Rate limiter, CSRF/origin validation, AES-256-GCM encryption
└── tests/                          # Unit, integration, ledger reconciliation, RBAC & RLS tests
```

---

## 3. Compliance & Financial Integrity Guarantees

1. **Zero Unapproved Return Promises**: Public pages and active investment catalogs only surface products with `status = 'active'`, `legal_approved = true`, `financial_approved = true`, and `funding_model_approved = true`. The proposed $10 / 20-day / 7%-daily concept is persisted solely as an inactive `draft`.
2. **No Principal Recycling**: `distributions` and `referral_rewards` require a verified external/revenue funding ledger account (`platform_yield_funding_pool`, `platform_referral_funding_pool`) with sufficient credit balance; debits against user deposit/principal pools are prohibited by both domain code and ledger account constraints.
3. **Immutable Double-Entry Accounting**: Database triggers forbid `UPDATE` and `DELETE` on `ledger_entries` and verify `SUM(DEBIT) == SUM(CREDIT)` on every committed `ledger_transaction`. Corrections require compensating reversal/adjustment entries.
4. **Independent Blockchain Verification**: Deposit submission or webhook notifications never credit funds based on client-supplied amounts/hashes; only verified on-chain receipts matching contract address, network, destination address, and required confirmation threshold transition deposits to `Confirmed` -> `Credited`.
5. **Credential & Key Isolation**: User password hashes and TOTP secrets are never returned by API serializers or admin endpoints. Blockchain signing keys reside strictly outside the source tree and ordinary DB tables (`process.env` / HSM / KMS signer interface).
