import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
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

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `scrypt$N=16384,r=8,p=1$${salt}$${derived.toString("hex")}`;
}

async function main() {
  const root = process.cwd();
  loadEnvFileIfExists(path.join(root, ".env.local"));
  loadEnvFileIfExists(path.join(root, ".env"));

  const adminUrl = process.env.DATABASE_ADMIN_URL || process.env.DATABASE_URL;
  if (!adminUrl) {
    throw new Error("DATABASE_ADMIN_URL or DATABASE_URL must be set.");
  }

  const pool = new Pool({ connectionString: adminUrl });
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query(`SELECT set_config('app.is_system', 'true', true)`);

    // 1. Seed Roles
    const roles = [
      { code: "user", name: "Standard User", description: "Authenticated platform client account" },
      { code: "super_admin", name: "Super Administrator", description: "Full governance, RBAC, and platform administration access" },
      { code: "finance_admin", name: "Finance Administrator", description: "Ledger reconciliation, treasury audit, distributions, and withdrawal execution" },
      { code: "compliance_officer", name: "Compliance Officer", description: "KYC/AML verification, sanctions screening, and product compliance approval" },
      { code: "support_admin", name: "Support Administrator", description: "Read-only client support and password reset link dispatch" },
      { code: "auditor", name: "Read-Only Auditor", description: "Independent read-only audit access across ledger, users, and compliance logs" },
    ];

    for (const r of roles) {
      await client.query(
        `INSERT INTO public.roles (code, name, description, is_system)
         VALUES ($1, $2, $3, TRUE)
         ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description`,
        [r.code, r.name, r.description]
      );
    }

    // 2. Seed Permissions
    const permissions = [
      { code: "users.read", module: "users", description: "View user directory and profile compliance summary" },
      { code: "users.suspend", module: "users", description: "Suspend or reactivate user accounts" },
      { code: "users.reset_password", module: "users", description: "Initiate secure user password reset email/token" },
      { code: "kyc.review", module: "compliance", description: "Review and approve/reject KYC submissions" },
      { code: "deposits.read", module: "deposits", description: "View crypto deposit records and confirmations" },
      { code: "deposits.review", module: "deposits", description: "Resolve underpayment/overpayment/wrong-network deposit reviews" },
      { code: "withdrawals.read", module: "withdrawals", description: "View crypto withdrawal queue" },
      { code: "withdrawals.approve", module: "withdrawals", description: "Approve, reject, or settle crypto withdrawals" },
      { code: "investments.manage", module: "investments", description: "Create draft investment products and review applications" },
      { code: "investments.activate", module: "investments", description: "Grant legal/financial approval and activate investment products" },
      { code: "referrals.read", module: "referrals", description: "View referral networks and reward audit trails" },
      { code: "referrals.manage", module: "referrals", description: "Approve referral rules, funding sources, or suspend abuse" },
      { code: "ledger.read", module: "financial", description: "View double-entry ledger, statements, and reconciliation" },
      { code: "ledger.adjust", module: "financial", description: "Post authorized reversal or adjustment ledger entries" },
      { code: "compliance.manage", module: "compliance", description: "Manage AML alerts, sanctions screening, and restrictions" },
      { code: "reports.export", module: "reports", description: "Export CSV and Excel operational & financial reports" },
      { code: "settings.manage", module: "settings", description: "Update platform settings, limits, and maintenance mode" },
      { code: "audit.read", module: "audit", description: "Inspect immutable audit logs and admin action history" },
      { code: "roles.manage", module: "rbac", description: "Assign and manage administrative role memberships" },
    ];

    for (const p of permissions) {
      await client.query(
        `INSERT INTO public.permissions (code, module, description)
         VALUES ($1, $2, $3)
         ON CONFLICT (code) DO UPDATE SET module = EXCLUDED.module, description = EXCLUDED.description`,
        [p.code, p.module, p.description]
      );
    }

    // 3. Map Permissions to Roles
    const rolePermMap: Record<string, string[]> = {
      super_admin: permissions.map((p) => p.code),
      finance_admin: [
        "users.read", "deposits.read", "deposits.review", "withdrawals.read",
        "withdrawals.approve", "investments.manage", "referrals.read",
        "ledger.read", "ledger.adjust", "reports.export", "audit.read",
      ],
      compliance_officer: [
        "users.read", "users.suspend", "kyc.review", "deposits.read",
        "deposits.review", "withdrawals.read", "investments.manage",
        "investments.activate", "referrals.read", "referrals.manage",
        "compliance.manage", "reports.export", "audit.read",
      ],
      support_admin: [
        "users.read", "users.reset_password", "deposits.read", "withdrawals.read", "referrals.read",
      ],
      auditor: [
        "users.read", "deposits.read", "withdrawals.read", "referrals.read",
        "ledger.read", "reports.export", "audit.read",
      ],
    };

    for (const [roleCode, permCodes] of Object.entries(rolePermMap)) {
      for (const permCode of permCodes) {
        await client.query(
          `INSERT INTO public.role_permissions (role_id, permission_id)
           SELECT r.id, p.id FROM public.roles r, public.permissions p
           WHERE r.code = $1 AND p.code = $2
           ON CONFLICT DO NOTHING`,
          [roleCode, permCode]
        );
      }
    }

    // 4. Seed System Ledger Accounts (USDT)
    const systemAccounts = [
      { code: "SYS:TREASURY:BEP20:USDT", type: "asset", category: "platform_treasury_bep20" },
      { code: "SYS:TREASURY:TRC20:USDT", type: "asset", category: "platform_treasury_trc20" },
      { code: "SYS:FEE_REVENUE:USDT", type: "revenue", category: "platform_fee_revenue" },
      { code: "SYS:YIELD_FUNDING_POOL:USDT", type: "equity", category: "platform_yield_funding_pool" },
      { code: "SYS:REFERRAL_FUNDING_POOL:USDT", type: "equity", category: "platform_referral_funding_pool" },
      { code: "SYS:EXTERNAL_CLEARING:USDT", type: "asset", category: "platform_external_clearing" },
      { code: "SYS:SUSPENSE:USDT", type: "liability", category: "platform_suspense" },
    ];

    for (const acc of systemAccounts) {
      await client.query(
        `INSERT INTO public.ledger_accounts (user_id, account_code, account_type, account_category, currency, is_system)
         VALUES (NULL, $1, $2, $3, 'USDT', TRUE)
         ON CONFLICT (account_code) DO NOTHING`,
        [acc.code, acc.type, acc.category]
      );
    }

    // 5. Seed Proposed Draft Investment Product (STRICTLY INACTIVE DRAFT)
    await client.query(
      `INSERT INTO public.investment_products (
        code, name, description, currency,
        minimum_investment, maximum_investment, duration_days,
        distribution_frequency, proposed_rate_percent, approved_return_methodology,
        risk_classification, principal_repayment_policy, status, is_active,
        legal_approved, financial_approved, funding_model_approved,
        funding_source_policy, eligible_jurisdictions, excluded_jurisdictions,
        disclosure_document_title, disclosure_document_text
      ) VALUES (
        'SV-DRAFT-20D-CONCEPT',
        'Proposed 20-Day Structured Concept (Inactive Draft)',
        'Draft commercial concept stored exclusively for licensed legal, regulatory, financial sustainability, and external funding model review. Not active or offered to clients.',
        'USDT',
        10.000000000000000000,
        50000.000000000000000000,
        20,
        'daily',
        7.0000,
        'UNAPPROVED DRAFT — Pending licensed legal & financial methodology validation',
        'high',
        'at_maturity',
        'draft',
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        'Pending verified independent revenue source attestation; principal recycling prohibited.',
        '["ALL_ALLOWED"]'::jsonb,
        '["KP","IR","SY","CU","RU"]'::jsonb,
        'Draft Concept Risk Disclosure (Internal Governance Record)',
        'IMPORTANT COMPLIANCE NOTICE: This product configuration is an unapproved commercial draft. Returns are not guaranteed, and activation is technically enforced to require signed Legal, Financial Sustainability, and Independent Funding Model approvals.'
      )
      ON CONFLICT (code) DO NOTHING`
    );

    // 6. Seed 7-Level Referral Configuration (STRICTLY INACTIVE)
    const referralLevels = [
      { level: 1, proposed: "5.0000" },
      { level: 2, proposed: "3.0000" },
      { level: 3, proposed: "2.0000" },
      { level: 4, proposed: "1.0000" },
      { level: 5, proposed: "1.0000" },
      { level: 6, proposed: "0.5000" },
      { level: 7, proposed: "0.5000" },
    ];
    for (const lvl of referralLevels) {
      await client.query(
        `INSERT INTO public.referral_levels (
          level, proposed_percentage, approved_percentage, is_active,
          eligibility_rule, legal_approved, funding_source_verified,
          funding_source_description
        ) VALUES (
          $1, $2, 0, FALSE,
          'verified_revenue_activity_only', FALSE, FALSE,
          'Pending independent revenue funding attestation; recruitment-only and principal-funded payouts prohibited.'
        )
        ON CONFLICT (level) DO NOTHING`,
        [lvl.level, lvl.proposed]
      );
    }

    // 7. Seed Platform Settings
    const settings = [
      {
        key: "general.platform",
        category: "general",
        isPublic: true,
        description: "Core platform identity and compliance disclosures",
        value: {
          platformName: "StrataVault",
          legalEntity: "StrataVault Digital Custody & Treasury Ltd. (Governance Prototype)",
          supportEmail: "compliance@stratavault.local",
          riskNotice: "Digital asset allocations carry substantial market, counterparty, and protocol risk. No returns are guaranteed.",
        },
      },
      {
        key: "networks.usdt",
        category: "networks",
        isPublic: true,
        description: "Supported USDT networks and confirmation requirements",
        value: {
          BEP20: {
            enabled: true,
            name: "BNB Smart Chain (BEP20)",
            chainId: 56,
            contract: process.env.USDT_BEP20_CONTRACT || "0x55d398326f99059fF775485246999027B3197955",
            requiredConfirmations: Number(process.env.BSC_REQUIRED_CONFIRMATIONS || 15),
            decimals: 18,
          },
          TRC20: {
            enabled: true,
            name: "TRON Network (TRC20)",
            contract: process.env.USDT_TRC20_CONTRACT || "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",
            requiredConfirmations: Number(process.env.TRON_REQUIRED_CONFIRMATIONS || 19),
            decimals: 6,
          },
        },
      },
      {
        key: "deposits.limits",
        category: "deposits",
        isPublic: true,
        description: "Minimum deposit and discrepancy thresholds",
        value: {
          minDepositUsdt: "10.00",
          underpaymentToleranceUsdt: "0.50",
          requireKycForCredit: false,
        },
      },
      {
        key: "withdrawals.limits",
        category: "withdrawals",
        isPublic: true,
        description: "Withdrawal limits, fees, and cooling-off rules",
        value: {
          minWithdrawalUsdt: "20.00",
          dailyLimitUsdt: "25000.00",
          singleTxReviewThresholdUsdt: "5000.00",
          networkFeeUsdt: { BEP20: "1.00", TRC20: "2.00" },
          requireKycVerified: true,
          requireMfa: true,
          newAllowlistCoolingOffHours: 24,
        },
      },
      {
        key: "compliance.jurisdictions",
        category: "compliance",
        isPublic: true,
        description: "Restricted jurisdictions and sanctions controls",
        value: {
          restrictedCountries: ["KP", "IR", "SY", "CU", "RU"],
          sanctionedAddresses: [],
        },
      },
      {
        key: "maintenance.mode",
        category: "maintenance",
        isPublic: true,
        description: "Global platform maintenance toggle",
        value: { enabled: false, message: "" },
      },
    ];

    for (const s of settings) {
      await client.query(
        `INSERT INTO public.platform_settings (setting_key, category, setting_value, description, is_public)
         VALUES ($1, $2, $3::jsonb, $4, $5)
         ON CONFLICT (setting_key) DO NOTHING`,
        [s.key, s.category, JSON.stringify(s.value), s.description, s.isPublic]
      );
    }

    // 8. Seed Exchange Rate (USDT/USD)
    await client.query(
      `INSERT INTO public.exchange_rates (base_currency, quote_currency, rate, source, effective_at)
       VALUES ('USDT', 'USD', 1.000000000000000000, 'system_peg_reference', '2026-01-01T00:00:00Z')
       ON CONFLICT (base_currency, quote_currency, effective_at) DO NOTHING`
    );

    // 9. Seed Notification Templates
    const templates = [
      ["account_registered", "both", "Welcome to StrataVault — Verify Your Email", "Your StrataVault account has been created. Please verify your email address to complete onboarding."],
      ["email_verified", "in_app", "Email Verified", "Your email address has been verified. Complete identity verification (KYC) to unlock full withdrawal capabilities."],
      ["kyc_status_updated", "both", "Identity Verification (KYC) Status Update", "Your identity verification submission status has been updated to {{status}}."],
      ["deposit_detected", "both", "USDT Deposit Detected on {{network}}", "An inbound {{amount}} USDT transfer on {{network}} ({{txHash}}) has been detected and is awaiting confirmations."],
      ["deposit_confirmed", "both", "USDT Deposit Confirmed & Credited", "Your {{amount}} USDT deposit on {{network}} has reached required confirmations and been posted to the double-entry ledger."],
      ["withdrawal_submitted", "both", "Withdrawal Request Submitted", "Your withdrawal request for {{amount}} USDT on {{network}} has entered compliance review."],
      ["withdrawal_reviewed", "both", "Withdrawal Request {{status}}", "Your withdrawal request ({{amount}} USDT) status is now {{status}}."],
      ["withdrawal_completed", "both", "Withdrawal Settled On-Chain", "Your withdrawal of {{amount}} USDT on {{network}} has been settled. Transaction hash: {{txHash}}."],
      ["investment_application_updated", "both", "Investment Application {{status}}", "Your application for {{productName}} ({{amount}} USDT) is now {{status}}."],
      ["distribution_posted", "both", "Approved Distribution Posted", "An approved distribution of {{amount}} USDT has been credited to your available wallet balance."],
      ["referral_reward_approved", "both", "Referral Reward Approved", "An eligible referral reward of {{amount}} USDT funded from verified platform revenue has been approved."],
      ["security_alert", "both", "Security Alert on Your Account", "{{message}}"],
    ] as const;

    for (const [code, channel, subject, body] of templates) {
      await client.query(
        `INSERT INTO public.notification_templates (code, channel, subject_template, body_template)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (code) DO NOTHING`,
        [code, channel, subject, body]
      );
    }

    // 9.5 Seed Inbuilt Crypto Payment Gateway Networks, Tokens & Checkpoints
    const bscChainId = Number(process.env.BSC_CHAIN_ID || 56);
    const bscTestnet = bscChainId === 97;
    const tronRpcUrl = process.env.TRON_RPC_URL || "https://api.trongrid.io";
    const tronTestnet = /nile|shasta/i.test(tronRpcUrl);

    await client.query(
      `INSERT INTO public.crypto_networks (
        code, name, adapter_type, chain_id, is_testnet, native_symbol,
        rpc_url, rpc_fallback_url, explorer_tx_url, explorer_address_url,
        required_confirmations, scan_batch_size, reorg_rollback_blocks,
        treasury_address, hd_xpub, health_status, is_active
      ) VALUES
      (
        'BEP20',
        $1,
        'evm',
        $2,
        $3,
        'BNB',
        $4,
        $5,
        $6,
        $7,
        $8,
        50,
        6,
        $9,
        $10,
        'unconfigured',
        TRUE
      ),
      (
        'TRC20',
        $11,
        'tron',
        0,
        $12,
        'TRX',
        $13,
        $14,
        $15,
        $16,
        $17,
        25,
        6,
        $18,
        $19,
        'unconfigured',
        TRUE
      )
      ON CONFLICT (code) DO NOTHING`,
      [
        bscTestnet ? "BNB Smart Chain Testnet (BEP20)" : "BNB Smart Chain (BEP20)",
        bscChainId,
        bscTestnet,
        process.env.BSC_RPC_URL || "https://bsc-dataseed.binance.org",
        process.env.BSC_RPC_FALLBACK_URL || "https://bsc-dataseed1.defibit.io",
        bscTestnet ? "https://testnet.bscscan.com/tx/" : "https://bscscan.com/tx/",
        bscTestnet ? "https://testnet.bscscan.com/address/" : "https://bscscan.com/address/",
        Number(process.env.BSC_REQUIRED_CONFIRMATIONS || 15),
        process.env.TREASURY_DEPOSIT_ADDRESS_BEP20 || "",
        process.env.HD_XPUB_BEP20 || "",
        tronTestnet ? "TRON Nile Testnet (TRC20)" : "TRON Mainnet (TRC20)",
        tronTestnet,
        tronRpcUrl,
        process.env.TRON_RPC_FALLBACK_URL || "",
        tronTestnet ? "https://nile.tronscan.org/#/transaction/" : "https://tronscan.org/#/transaction/",
        tronTestnet ? "https://nile.tronscan.org/#/address/" : "https://tronscan.org/#/address/",
        Number(process.env.TRON_REQUIRED_CONFIRMATIONS || 19),
        process.env.TREASURY_DEPOSIT_ADDRESS_TRC20 || "",
        process.env.HD_XPUB_TRC20 || "",
      ]
    );

    await client.query(
      `INSERT INTO public.crypto_tokens (
        network_code, symbol, name, contract_address, decimals,
        min_deposit, max_deposit, underpayment_tolerance,
        min_withdrawal, max_withdrawal, withdrawal_fee, is_active
      ) VALUES
      (
        'BEP20', 'USDT', 'Tether USD (BEP20)',
        $1, 18,
        10.000000000000000000, 1000000.000000000000000000, 0.500000000000000000,
        20.000000000000000000, 500000.000000000000000000, 1.000000000000000000, TRUE
      ),
      (
        'TRC20', 'USDT', 'Tether USD (TRC20)',
        $2, 6,
        10.000000000000000000, 1000000.000000000000000000, 0.500000000000000000,
        20.000000000000000000, 500000.000000000000000000, 2.000000000000000000, TRUE
      )
      ON CONFLICT (network_code, symbol) DO NOTHING`,
      [
        process.env.USDT_BEP20_CONTRACT || "0x55d398326f99059fF775485246999027B3197955",
        process.env.USDT_TRC20_CONTRACT || "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",
      ]
    );

    await client.query(
      `INSERT INTO public.crypto_block_checkpoints (network_code, last_scanned_block, status)
       VALUES ('BEP20', 0, 'idle'), ('TRC20', 0, 'idle')
       ON CONFLICT (network_code) DO NOTHING`
    );

    // 10. Optional Super Admin bootstrap ONLY via env vars (never hardcoded in source)
    const adminEmail = process.env.SEED_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
    const adminPassword = process.env.SEED_SUPER_ADMIN_PASSWORD;
    if (adminEmail && adminPassword) {
      const existingAdmin = await client.query(
        `SELECT id FROM public.users WHERE email = $1`,
        [adminEmail]
      );
      if (existingAdmin.rowCount === 0) {
        const pwHash = await hashPassword(adminPassword);
        const insertedUser = await client.query<{ id: string }>(
          `INSERT INTO public.users (email, password_hash, status, email_verified, email_verified_at)
           VALUES ($1, $2, 'active', TRUE, NOW())
           RETURNING id`,
          [adminEmail, pwHash]
        );
        const adminId = insertedUser.rows[0]!.id;
        await client.query(
          `INSERT INTO public.user_profiles (user_id, full_name, phone_number, country_code, kyc_status)
           VALUES ($1, 'Platform Super Admin', '+10000000000', 'US', 'verified')`,
          [adminId]
        );
        await client.query(
          `INSERT INTO public.wallets (user_id, currency) VALUES ($1, 'USDT')`,
          [adminId]
        );
        const refCode = `SV${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
        await client.query(
          `INSERT INTO public.referral_codes (user_id, code) VALUES ($1, $2)`,
          [adminId, refCode]
        );
        await client.query(
          `INSERT INTO public.user_roles (user_id, role_id)
           SELECT $1, id FROM public.roles WHERE code IN ('user', 'super_admin')`,
          [adminId]
        );
        // Provision user ledger accounts
        const userAccCategories = [
          { cat: "user_available", type: "liability" },
          { cat: "user_pending", type: "liability" },
          { cat: "user_restricted", type: "liability" },
          { cat: "user_invested_principal", type: "liability" },
          { cat: "user_referral_pending", type: "liability" },
          { cat: "user_referral_available", type: "liability" },
        ];
        for (const ua of userAccCategories) {
          await client.query(
            `INSERT INTO public.ledger_accounts (user_id, account_code, account_type, account_category, currency, is_system)
             VALUES ($1, $2, $3, $4, 'USDT', FALSE)`,
            [adminId, `USR:${adminId}:${ua.cat}:USDT`, ua.type, ua.cat]
          );
        }
        console.log(`[seed] Created initial Super Admin from environment configuration: ${adminEmail}`);
      }
    }

    await client.query("COMMIT");
    console.log("[seed] Database seeded successfully.");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("[seed] Seed failed:", err);
  process.exit(1);
});
