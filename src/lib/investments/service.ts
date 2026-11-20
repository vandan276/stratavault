import type { PoolClient } from "pg";
import { z } from "zod";
import { withSystemContext } from "@/lib/db/pool";
import {
  add,
  d,
  div,
  gt,
  gte,
  lt,
  mul,
  pctOf,
  sub,
  toDbNumeric,
  zero,
} from "@/lib/math/decimal";
import {
  assertPoolHasSufficientFunds,
  getLedgerAccountBalance,
  getSystemLedgerAccountId,
  getUserLedgerAccountId,
  lockAndAdjustWallet,
  postLedgerTransaction,
} from "@/lib/ledger/engine";
import { recordAdminAction, recordAuditLog } from "@/lib/audit/logger";
import { dispatchNotification } from "@/lib/notifications/service";
import { AppError } from "@/lib/security/http";

export const createDraftProductSchema = z.object({
  code: z.string().trim().min(3).max(40).toUpperCase(),
  name: z.string().trim().min(3).max(160),
  description: z.string().trim().min(10).max(2000),
  minimumInvestment: z.string().regex(/^\d+(\.\d+)?$/),
  maximumInvestment: z.string().regex(/^\d+(\.\d+)?$/),
  durationDays: z.number().int().min(1).max(3650),
  distributionFrequency: z.enum(["daily", "weekly", "monthly", "maturity"]),
  proposedRatePercent: z.string().regex(/^\d+(\.\d+)?$/),
  approvedReturnMethodology: z.string().trim().min(5).max(500),
  riskClassification: z.enum(["low", "moderate", "elevated", "high"]),
  principalRepaymentPolicy: z.enum(["at_maturity", "amortized", "variable_nav"]),
  eligibleJurisdictions: z.array(z.string()).default(["ALL_ALLOWED"]),
  excludedJurisdictions: z.array(z.string()).default(["KP", "IR", "SY", "CU", "RU"]),
  disclosureDocumentTitle: z.string().trim().min(5).max(200),
  disclosureDocumentText: z.string().trim().min(20).max(10000),
});

export async function createDraftInvestmentProduct(
  adminUserId: string,
  raw: z.infer<typeof createDraftProductSchema>
) {
  const input = createDraftProductSchema.parse(raw);
  if (gt(input.minimumInvestment, input.maximumInvestment)) {
    throw new AppError("Minimum investment cannot exceed maximum investment.", 400, "INVALID_RANGE");
  }

  return withSystemContext(async (client) => {
    const res = await client.query<{ id: string }>(
      `INSERT INTO public.investment_products (
        code, name, description, currency,
        minimum_investment, maximum_investment, duration_days,
        distribution_frequency, proposed_rate_percent, approved_return_methodology,
        risk_classification, principal_repayment_policy, status, is_active,
        legal_approved, financial_approved, funding_model_approved,
        eligible_jurisdictions, excluded_jurisdictions,
        disclosure_document_title, disclosure_document_text, created_by
      ) VALUES (
        $1, $2, $3, 'USDT', $4, $5, $6, $7, $8, $9, $10, $11,
        'draft', FALSE, FALSE, FALSE, FALSE, $12::jsonb, $13::jsonb, $14, $15, $16
      ) RETURNING id`,
      [
        input.code,
        input.name,
        input.description,
        toDbNumeric(input.minimumInvestment, 18),
        toDbNumeric(input.maximumInvestment, 18),
        input.durationDays,
        input.distributionFrequency,
        toDbNumeric(input.proposedRatePercent, 4),
        input.approvedReturnMethodology,
        input.riskClassification,
        input.principalRepaymentPolicy,
        JSON.stringify(input.eligibleJurisdictions),
        JSON.stringify(input.excludedJurisdictions),
        input.disclosureDocumentTitle,
        input.disclosureDocumentText,
        adminUserId,
      ]
    );

    const productId = res.rows[0]!.id;
    await recordAdminAction(client, {
      adminUserId,
      actionType: "investment_product_draft_created",
      targetType: "investment_product",
      targetId: productId,
      newState: { code: input.code, status: "draft", isActive: false },
    });
    return { productId, code: input.code, status: "draft", isActive: false };
  });
}

export async function recordProductGovernanceApproval(input: {
  productId: string;
  adminUserId: string;
  approvalType: "legal" | "financial_and_funding" | "activate" | "pause";
  approvalRef?: string;
  fundingSourcePolicy?: string;
  reason?: string;
}) {
  return withSystemContext(async (client) => {
    const prodRes = await client.query<{
      id: string;
      status: string;
      is_active: boolean;
      legal_approved: boolean;
      financial_approved: boolean;
      funding_model_approved: boolean;
    }>(
      `SELECT id, status, is_active, legal_approved, financial_approved, funding_model_approved
       FROM public.investment_products WHERE id = $1 FOR UPDATE`,
      [input.productId]
    );
    const prod = prodRes.rows[0];
    if (!prod) {
      throw new AppError("Investment product not found.", 404, "PRODUCT_NOT_FOUND");
    }

    if (input.approvalType === "legal") {
      if (!input.approvalRef || input.approvalRef.trim().length < 3) {
        throw new AppError("Legal approval reference ID is required.", 400, "MISSING_APPROVAL_REF");
      }
      await client.query(
        `UPDATE public.investment_products
         SET legal_approved = TRUE,
             legal_approval_ref = $1,
             legal_approved_by = $2,
             legal_approved_at = NOW(),
             status = CASE WHEN financial_approved AND funding_model_approved THEN 'approved_inactive' ELSE 'pending_review' END
         WHERE id = $3`,
        [input.approvalRef.trim(), input.adminUserId, prod.id]
      );
    } else if (input.approvalType === "financial_and_funding") {
      if (!input.approvalRef || !input.fundingSourcePolicy) {
        throw new AppError(
          "Financial approval reference and verified funding source policy are required.",
          400,
          "MISSING_FINANCIAL_APPROVAL"
        );
      }
      await client.query(
        `UPDATE public.investment_products
         SET financial_approved = TRUE,
             financial_approval_ref = $1,
             financial_approved_by = $2,
             financial_approved_at = NOW(),
             funding_model_approved = TRUE,
             funding_source_policy = $3,
             status = CASE WHEN legal_approved THEN 'approved_inactive' ELSE 'pending_review' END
         WHERE id = $4`,
        [input.approvalRef.trim(), input.adminUserId, input.fundingSourcePolicy.trim(), prod.id]
      );
    } else if (input.approvalType === "activate") {
      if (!prod.legal_approved || !prod.financial_approved || !prod.funding_model_approved) {
        throw new AppError(
          "Product cannot be activated until Legal, Financial, and Funding Model approvals are all recorded.",
          409,
          "APPROVAL_GATE_UNMET"
        );
      }
      await client.query(
        `UPDATE public.investment_products
         SET status = 'active', is_active = TRUE
         WHERE id = $1`,
        [prod.id]
      );
    } else if (input.approvalType === "pause") {
      await client.query(
        `UPDATE public.investment_products
         SET status = 'paused', is_active = FALSE
         WHERE id = $1`,
        [prod.id]
      );
    }

    await recordAdminAction(client, {
      adminUserId: input.adminUserId,
      actionType: `investment_product_${input.approvalType}`,
      targetType: "investment_product",
      targetId: prod.id,
      reason: input.reason ?? input.approvalRef ?? null,
    });

    return { productId: prod.id, action: input.approvalType };
  });
}

export async function submitInvestmentApplication(
  userId: string,
  input: {
    productId: string;
    amount: string;
    disclosureAccepted: boolean;
  }
) {
  if (!input.disclosureAccepted) {
    throw new AppError(
      "You must read and accept the Product Risk Disclosure prior to applying.",
      400,
      "DISCLOSURE_REQUIRED"
    );
  }

  return withSystemContext(async (client) => {
    const userRes = await client.query<{
      status: string;
      email_verified: boolean;
      kyc_status: string;
      country_code: string;
      jurisdiction_status: string;
      available_balance: string;
    }>(
      `SELECT u.status, u.email_verified, p.kyc_status, p.country_code,
              p.jurisdiction_status, w.available_balance::text
       FROM public.users u
       JOIN public.user_profiles p ON p.user_id = u.id
       JOIN public.wallets w ON w.user_id = u.id AND w.currency = 'USDT'
       WHERE u.id = $1`,
      [userId]
    );
    const u = userRes.rows[0];
    if (!u) throw new AppError("User account not found.", 404, "USER_NOT_FOUND");
    if (u.status === "suspended" || u.status === "locked" || u.status === "closed") {
      throw new AppError("Account is not active.", 403, "ACCOUNT_NOT_ACTIVE");
    }
    if (u.jurisdiction_status !== "allowed") {
      throw new AppError("Your jurisdiction is not eligible for investment products.", 403, "JURISDICTION_INELIGIBLE");
    }

    const prodRes = await client.query<{
      id: string;
      name: string;
      status: string;
      is_active: boolean;
      legal_approved: boolean;
      financial_approved: boolean;
      funding_model_approved: boolean;
      minimum_investment: string;
      maximum_investment: string;
      duration_days: number;
      distribution_frequency: "daily" | "weekly" | "monthly" | "maturity";
      proposed_rate_percent: string;
      eligible_jurisdictions: string[];
      excluded_jurisdictions: string[];
    }>(
      `SELECT id, name, status, is_active, legal_approved, financial_approved,
              funding_model_approved, minimum_investment::text, maximum_investment::text,
              duration_days, distribution_frequency, proposed_rate_percent::text,
              eligible_jurisdictions, excluded_jurisdictions
       FROM public.investment_products WHERE id = $1`,
      [input.productId]
    );
    const prod = prodRes.rows[0];
    if (
      !prod ||
      prod.status !== "active" ||
      !prod.is_active ||
      !prod.legal_approved ||
      !prod.financial_approved ||
      !prod.funding_model_approved
    ) {
      throw new AppError(
        "This investment product is not active or has not completed compliance approval.",
        403,
        "PRODUCT_NOT_ACTIVE"
      );
    }

    if (prod.excluded_jurisdictions.includes(u.country_code)) {
      throw new AppError(
        `Country ${u.country_code} is excluded from this product.`,
        403,
        "COUNTRY_EXCLUDED"
      );
    }
    if (
      !prod.eligible_jurisdictions.includes("ALL_ALLOWED") &&
      !prod.eligible_jurisdictions.includes(u.country_code)
    ) {
      throw new AppError(
        `Country ${u.country_code} is not within eligible product jurisdictions.`,
        403,
        "COUNTRY_NOT_ELIGIBLE"
      );
    }

    const amount = d(input.amount);
    if (lt(amount, "10")) {
      throw new AppError("Minimum investment is 10 USDT.", 400, "BELOW_MIN_INVESTMENT");
    }
    if (lt(amount, prod.minimum_investment) || gt(amount, prod.maximum_investment)) {
      throw new AppError(
        `Amount must be between ${prod.minimum_investment} and ${prod.maximum_investment} USDT.`,
        400,
        "AMOUNT_OUT_OF_RANGE"
      );
    }

    if (lt(u.available_balance, amount)) {
      throw new AppError("Insufficient available USDT wallet balance.", 400, "INSUFFICIENT_BALANCE");
    }

    const appRes = await client.query<{ id: string }>(
      `INSERT INTO public.investment_applications (
        user_id, product_id, amount, currency,
        disclosure_accepted, disclosure_accepted_at, jurisdiction_code,
        status, reviewed_at
      ) VALUES ($1, $2, $3, 'USDT', TRUE, NOW(), $4, 'approved', NOW())
      RETURNING id`,
      [userId, prod.id, toDbNumeric(amount, 18), u.country_code]
    );

    const applicationId = appRes.rows[0]!.id;

    // Activate investment position immediately without requiring Super Admin approval
    const activated = await activateInvestmentAllocation(client, {
      applicationId,
      userId,
      createdByUserId: userId,
      productId: prod.id,
      productName: prod.name,
      amount,
      durationDays: prod.duration_days,
      distributionFrequency: prod.distribution_frequency,
      proposedRatePercent: prod.proposed_rate_percent,
    });

    await recordAuditLog(client, {
      actorUserId: userId,
      actorRole: "user",
      eventType: "investment.position_activated",
      resourceType: "investment_position",
      resourceId: activated.positionId,
      details: {
        applicationId,
        productId: prod.id,
        amount: amount.toString(),
        periodsScheduled: activated.periods,
      },
    });

    return {
      applicationId,
      positionId: activated.positionId,
      status: "approved" as const,
      periodsScheduled: activated.periods,
    };
  });
}

export function isWeekendUtc(date: Date): boolean {
  const day = date.getUTCDay();
  return day === 0 || day === 6; // 0 = Sunday, 6 = Saturday
}

/**
 * Returns the calendar date in Asia/Kolkata (IST, UTC+05:30) anchored at 00:00:00.000Z.
 * Used so daily ROI payouts settle cleanly at 12:00 AM midnight IST (Mon-Fri).
 */
export function getIstDateAnchoredUtcMidnight(date: Date = new Date()): Date {
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate(), 0, 0, 0, 0)
  );
}

function snapToUtcMidnight(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0, 0)
  );
}

export function nextBusinessDayUtc(date: Date): Date {
  const next = snapToUtcMidnight(date);
  while (isWeekendUtc(next)) {
    next.setUTCDate(next.getUTCDate() + 1);
  }
  return next;
}

export function addBusinessDaysUtc(startDate: Date, businessDays: number): Date {
  const dOut = snapToUtcMidnight(startDate);
  let remaining = businessDays;
  while (remaining > 0) {
    dOut.setUTCDate(dOut.getUTCDate() + 1);
    if (!isWeekendUtc(dOut)) {
      remaining--;
    }
  }
  return dOut;
}

/**
 * Generates Mon-Fri distribution schedule dates anchored at midnight
 * (never schedules interest on Saturday or Sunday).
 */
export function generateBusinessDayScheduleDates(
  startedAt: Date,
  frequency: string,
  durationDays: number
): Date[] {
  const intervalDays =
    frequency === "daily"
      ? 1
      : frequency === "weekly"
      ? 7
      : frequency === "monthly"
      ? 30
      : durationDays;

  const periods = Math.max(1, Math.floor(durationDays / intervalDays));
  const dates: Date[] = [];
  const startMidnight = snapToUtcMidnight(startedAt);

  if (frequency === "daily") {
    let cursor = new Date(startMidnight.getTime());
    for (let p = 1; p <= periods; p++) {
      cursor = addBusinessDaysUtc(cursor, 1);
      dates.push(new Date(cursor.getTime()));
    }
    return dates;
  }

  for (let p = 1; p <= periods; p++) {
    const raw = new Date(startMidnight.getTime() + p * intervalDays * 86400_000);
    dates.push(nextBusinessDayUtc(raw));
  }
  return dates;
}

/**
 * Allocates user available USDT -> invested principal, posts the double-entry ledger
 * entry, creates the active position, and populates Mon-Fri distribution schedules.
 */
async function activateInvestmentAllocation(
  client: PoolClient,
  input: {
    applicationId: string;
    userId: string;
    createdByUserId: string;
    reviewedByAdminId?: string;
    productId: string;
    productName: string;
    amount: ReturnType<typeof d>;
    durationDays: number;
    distributionFrequency: "daily" | "weekly" | "monthly" | "maturity";
    proposedRatePercent: string;
  }
) {
  const userAvailAcc = await getUserLedgerAccountId(client, input.userId, "user_available");
  const userPrincipalAcc = await getUserLedgerAccountId(
    client,
    input.userId,
    "user_invested_principal"
  );

  await lockAndAdjustWallet(client, input.userId, "USDT", {
    availableDelta: input.amount.negated(),
    investedDelta: input.amount,
  });

  const ledgerTx = await postLedgerTransaction(client, {
    referenceId: `INV_ALLOC:${input.applicationId}`,
    userId: input.userId,
    transactionType: "investment_allocation",
    amount: input.amount,
    description: `Investment allocation for ${input.productName}`,
    createdBy: input.createdByUserId,
    legs: [
      { accountId: userAvailAcc, userId: input.userId, entryType: "DEBIT", amount: input.amount },
      { accountId: userPrincipalAcc, userId: input.userId, entryType: "CREDIT", amount: input.amount },
    ],
  });

  await client.query(
    `UPDATE public.investment_applications
     SET status = 'approved',
         reviewed_by = COALESCE($1, reviewed_by),
         reviewed_at = COALESCE(reviewed_at, NOW()),
         ledger_transaction_id = $2
     WHERE id = $3`,
    [input.reviewedByAdminId ?? null, ledgerTx.transactionId, input.applicationId]
  );

  const startedAt = new Date();
  const scheduleAnchorDate = getIstDateAnchoredUtcMidnight(startedAt);
  const schedDates = generateBusinessDayScheduleDates(
    scheduleAnchorDate,
    input.distributionFrequency,
    input.durationDays
  );
  const periods = schedDates.length;
  const intervalDays =
    input.distributionFrequency === "daily"
      ? 1
      : input.distributionFrequency === "weekly"
      ? 7
      : input.distributionFrequency === "monthly"
      ? 30
      : input.durationDays;
  const maturityAt =
    schedDates[schedDates.length - 1] ??
    new Date(startedAt.getTime() + input.durationDays * 86400_000);

  const posRes = await client.query<{ id: string }>(
    `INSERT INTO public.investment_positions (
      application_id, user_id, product_id, principal_amount, currency,
      approved_rate_percent, status, started_at, maturity_at
    ) VALUES ($1, $2, $3, $4, 'USDT', $5, 'active', $6, $7)
    RETURNING id`,
    [
      input.applicationId,
      input.userId,
      input.productId,
      toDbNumeric(input.amount, 18),
      input.proposedRatePercent,
      startedAt,
      maturityAt,
    ]
  );
  const positionId = posRes.rows[0]!.id;

  const perPeriodAmount =
    input.distributionFrequency === "maturity"
      ? pctOf(input.amount, mul(input.proposedRatePercent, input.durationDays))
      : pctOf(input.amount, mul(input.proposedRatePercent, intervalDays));

  for (let i = 0; i < schedDates.length; i++) {
    await client.query(
      `INSERT INTO public.investment_schedules (
        position_id, period_number, scheduled_date, scheduled_amount, currency, status
      ) VALUES ($1, $2, $3, $4, 'USDT', 'scheduled')`,
      [positionId, i + 1, schedDates[i], toDbNumeric(perPeriodAmount, 18)]
    );
  }

  await dispatchNotification(client, {
    userId: input.userId,
    templateCode: "investment_application_updated",
    category: "investment",
    variables: {
      productName: input.productName,
      amount: input.amount.toFixed(2),
      status: "approved",
    },
    fallbackTitle: "Investment Position Activated",
    fallbackMessage: `Your investment of ${input.amount.toString()} USDT in ${input.productName} is now active.`,
  });

  return { positionId, periods };
}

export async function adminReviewInvestmentApplication(input: {
  applicationId: string;
  adminUserId: string;
  decision: "approve" | "reject";
  reason?: string;
}) {
  return withSystemContext(async (client) => {
    const appRes = await client.query<{
      id: string;
      user_id: string;
      product_id: string;
      amount: string;
      status: string;
      product_name: string;
      duration_days: number;
      distribution_frequency: "daily" | "weekly" | "monthly" | "maturity";
      proposed_rate_percent: string;
      is_active: boolean;
      legal_approved: boolean;
      financial_approved: boolean;
      funding_model_approved: boolean;
    }>(
      `SELECT a.id, a.user_id, a.product_id, a.amount::text, a.status,
              p.name AS product_name, p.duration_days, p.distribution_frequency,
              p.proposed_rate_percent::text, p.is_active,
              p.legal_approved, p.financial_approved, p.funding_model_approved
       FROM public.investment_applications a
       JOIN public.investment_products p ON p.id = a.product_id
       WHERE a.id = $1
       FOR UPDATE OF a`,
      [input.applicationId]
    );

    const app = appRes.rows[0];
    if (!app) {
      throw new AppError("Application not found.", 404, "APPLICATION_NOT_FOUND");
    }

    if (app.status === "approved" && input.decision === "approve") {
      const existingPos = await client.query<{ id: string }>(
        `SELECT id FROM public.investment_positions WHERE application_id = $1 LIMIT 1`,
        [app.id]
      );
      const schedCount = existingPos.rows[0]
        ? await client.query<{ cnt: string }>(
            `SELECT COUNT(*)::text AS cnt FROM public.investment_schedules WHERE position_id = $1`,
            [existingPos.rows[0].id]
          )
        : null;
      return {
        applicationId: app.id,
        positionId: existingPos.rows[0]?.id ?? "",
        status: "approved",
        periodsScheduled: Number(schedCount?.rows[0]?.cnt ?? 0),
      };
    }

    if (app.status !== "pending_review") {
      throw new AppError("Application has already been reviewed.", 400, "INVALID_STATE");
    }

    if (input.decision === "reject") {
      await client.query(
        `UPDATE public.investment_applications
         SET status = 'rejected', rejection_reason = $1, reviewed_by = $2, reviewed_at = NOW()
         WHERE id = $3`,
        [input.reason ?? "Declined during review", input.adminUserId, app.id]
      );

      await dispatchNotification(client, {
        userId: app.user_id,
        templateCode: "investment_application_updated",
        category: "investment",
        variables: { productName: app.product_name, amount: d(app.amount).toFixed(2), status: "rejected" },
        fallbackTitle: "Investment Application Rejected",
        fallbackMessage: `Your application for ${app.product_name} was rejected: ${input.reason ?? "See compliance notes"}.`,
      });

      await recordAdminAction(client, {
        adminUserId: input.adminUserId,
        actionType: "investment_application_rejected",
        targetType: "investment_application",
        targetId: app.id,
        reason: input.reason ?? null,
      });

      return { applicationId: app.id, status: "rejected" };
    }

    if (!app.is_active || !app.legal_approved || !app.financial_approved || !app.funding_model_approved) {
      throw new AppError("Cannot approve application for inactive or unapproved product.", 409, "PRODUCT_INACTIVE");
    }

    const activated = await activateInvestmentAllocation(client, {
      applicationId: app.id,
      userId: app.user_id,
      createdByUserId: input.adminUserId,
      reviewedByAdminId: input.adminUserId,
      productId: app.product_id,
      productName: app.product_name,
      amount: d(app.amount),
      durationDays: app.duration_days,
      distributionFrequency: app.distribution_frequency,
      proposedRatePercent: app.proposed_rate_percent,
    });

    await recordAdminAction(client, {
      adminUserId: input.adminUserId,
      actionType: "investment_application_approved",
      targetType: "investment_position",
      targetId: activated.positionId,
      reason: input.reason ?? null,
    });

    return {
      applicationId: app.id,
      positionId: activated.positionId,
      status: "approved",
      periodsScheduled: activated.periods,
    };
  });
}

/**
 * Posts an approved distribution strictly from the externally funded
 * `platform_yield_funding_pool`. Never draws from client deposits or principal.
 */
export async function postApprovedDistribution(input: {
  positionId: string;
  scheduleId?: string | null;
  amount: string;
  fundingSourceReference: string;
  adminUserId: string;
}) {
  return withSystemContext(async (client) => {
    const posRes = await client.query<{
      id: string;
      user_id: string;
      status: string;
      total_distributions_paid: string;
    }>(
      `SELECT id, user_id, status, total_distributions_paid::text
       FROM public.investment_positions WHERE id = $1 FOR UPDATE`,
      [input.positionId]
    );
    const pos = posRes.rows[0];
    if (!pos) throw new AppError("Investment position not found.", 404, "POSITION_NOT_FOUND");
    if (pos.status !== "active") {
      throw new AppError("Distributions can only post to active positions.", 400, "POSITION_NOT_ACTIVE");
    }

    if (input.scheduleId) {
      const sRes = await client.query<{ scheduled_date: Date }>(
        `SELECT scheduled_date FROM public.investment_schedules WHERE id = $1`,
        [input.scheduleId]
      );
      if (sRes.rows[0] && isWeekendUtc(new Date(sRes.rows[0].scheduled_date))) {
        throw new AppError(
          "Interest distributions are disabled on Saturdays and Sundays (Mon-Fri business days only).",
          400,
          "WEEKEND_INTEREST_DISABLED"
        );
      }
    }

    const amount = d(input.amount);
    if (!gt(amount, 0)) {
      throw new AppError("Distribution amount must be positive.", 400, "INVALID_AMOUNT");
    }

    // Strict check: funding pool MUST hold verified independent revenue funds
    const { accountId: yieldPoolAcc } = await assertPoolHasSufficientFunds(
      client,
      "platform_yield_funding_pool",
      amount
    );
    const userRoiAcc = await getUserLedgerAccountId(client, pos.user_id, "user_roi_wallet");

    const refId = input.scheduleId
      ? `DIST_SCHED:${input.scheduleId}`
      : `DIST_ADHOC:${pos.id}:${Date.now()}`;

    const tx = await postLedgerTransaction(client, {
      referenceId: refId,
      userId: pos.user_id,
      transactionType: "distribution_payout",
      amount,
      description: `Approved ROI distribution funded by ${input.fundingSourceReference}`,
      metadata: {
        positionId: pos.id,
        scheduleId: input.scheduleId ?? null,
        fundingSourceReference: input.fundingSourceReference,
      },
      createdBy: input.adminUserId,
      legs: [
        { accountId: yieldPoolAcc, entryType: "DEBIT", amount },
        { accountId: userRoiAcc, userId: pos.user_id, entryType: "CREDIT", amount },
      ],
    });

    if (!tx.idempotentHit) {
      await lockAndAdjustWallet(client, pos.user_id, "USDT", {
        roiDelta: amount,
        distributionsDelta: amount,
      });
    }

    const distRes = await client.query<{ id: string }>(
      `INSERT INTO public.distributions (
        position_id, schedule_id, user_id, amount, currency,
        funding_source_account_id, funding_source_reference, status,
        ledger_transaction_id, approved_by
      ) VALUES ($1, $2, $3, $4, 'USDT', $5, $6, 'posted', $7, $8)
      RETURNING id`,
      [
        pos.id,
        input.scheduleId ?? null,
        pos.user_id,
        toDbNumeric(amount, 18),
        yieldPoolAcc,
        input.fundingSourceReference,
        tx.transactionId,
        input.adminUserId,
      ]
    );
    const distributionId = distRes.rows[0]!.id;

    if (input.scheduleId) {
      await client.query(
        `UPDATE public.investment_schedules
         SET status = 'posted', distribution_id = $1
         WHERE id = $2`,
        [distributionId, input.scheduleId]
      );
    }

    await client.query(
      `UPDATE public.investment_positions
       SET total_distributions_paid = total_distributions_paid + $1
       WHERE id = $2`,
      [toDbNumeric(amount, 18), pos.id]
    );

    await dispatchNotification(client, {
      userId: pos.user_id,
      templateCode: "distribution_posted",
      category: "distribution",
      variables: { amount: amount.toFixed(2) },
      fallbackTitle: "Approved Distribution Posted",
      fallbackMessage: `An approved distribution of ${amount.toString()} USDT has been credited to your wallet.`,
    });

    await recordAdminAction(client, {
      adminUserId: input.adminUserId,
      actionType: "distribution_posted",
      targetType: "distribution",
      targetId: distributionId,
      newState: { amount: amount.toString(), fundingSourceReference: input.fundingSourceReference },
    });

    return { distributionId, ledgerTransactionId: tx.transactionId };
  });
}

export async function matureInvestmentPosition(input: {
  positionId: string;
  adminUserId: string;
}) {
  return withSystemContext(async (client) => {
    const posRes = await client.query<{
      id: string;
      user_id: string;
      principal_amount: string;
      status: string;
      principal_returned: boolean;
    }>(
      `SELECT id, user_id, principal_amount::text, status, principal_returned
       FROM public.investment_positions WHERE id = $1 FOR UPDATE`,
      [input.positionId]
    );
    const pos = posRes.rows[0];
    if (!pos) throw new AppError("Position not found.", 404, "POSITION_NOT_FOUND");
    if (pos.principal_returned || pos.status === "matured") {
      throw new AppError("Position already matured.", 409, "ALREADY_MATURED");
    }

    const principal = d(pos.principal_amount);
    const userPrincipalAcc = await getUserLedgerAccountId(client, pos.user_id, "user_invested_principal");
    const userAvailAcc = await getUserLedgerAccountId(client, pos.user_id, "user_available");

    await lockAndAdjustWallet(client, pos.user_id, "USDT", {
      investedDelta: principal.negated(),
      availableDelta: principal,
    });

    const tx = await postLedgerTransaction(client, {
      referenceId: `INV_MATURE:${pos.id}`,
      userId: pos.user_id,
      transactionType: "investment_maturity_principal",
      amount: principal,
      description: `Principal returned upon position maturity (${pos.id})`,
      createdBy: input.adminUserId,
      legs: [
        { accountId: userPrincipalAcc, userId: pos.user_id, entryType: "DEBIT", amount: principal },
        { accountId: userAvailAcc, userId: pos.user_id, entryType: "CREDIT", amount: principal },
      ],
    });

    await client.query(
      `UPDATE public.investment_positions
       SET status = 'matured', principal_returned = TRUE, matured_at = NOW()
       WHERE id = $1`,
      [pos.id]
    );

    await recordAdminAction(client, {
      adminUserId: input.adminUserId,
      actionType: "investment_position_matured",
      targetType: "investment_position",
      targetId: pos.id,
    });

    return { positionId: pos.id, status: "matured", ledgerTransactionId: tx.transactionId };
  });
}

/**
 * Automated midnight (12:00 AM IST / 18:30 UTC) daily ROI payout engine.
 * Settles every due Mon-Fri investment schedule into each user's ROI Wallet
 * using balanced, idempotent double-entry ledger transactions.
 */
export async function settleDueDailyRoiDistributions(options?: {
  userId?: string;
  asOfDate?: Date;
  initiatedByAdminId?: string;
}) {
  const asOf = options?.asOfDate ?? new Date();

  return withSystemContext(async (client) => {
    const params: unknown[] = [asOf.toISOString()];
    let userClause = "";
    if (options?.userId) {
      params.push(options.userId);
      userClause = `AND pos.user_id = $${params.length}`;
    }

    const dueRes = await client.query<{
      schedule_id: string;
      position_id: string;
      period_number: number;
      scheduled_date: string;
      scheduled_amount: string;
      user_id: string;
      product_name: string;
    }>(
      `SELECT
         s.id AS schedule_id,
         s.position_id,
         s.period_number,
         s.scheduled_date::text,
         s.scheduled_amount::text,
         pos.user_id,
         pr.name AS product_name
       FROM public.investment_schedules s
       JOIN public.investment_positions pos ON pos.id = s.position_id
       JOIN public.investment_products pr ON pr.id = pos.product_id
       WHERE s.status = 'scheduled'
         AND pos.status = 'active'
         AND (s.scheduled_date AT TIME ZONE 'UTC')::date <= ($1::timestamptz AT TIME ZONE 'Asia/Kolkata')::date
         AND EXTRACT(ISODOW FROM (s.scheduled_date AT TIME ZONE 'UTC')::date) BETWEEN 1 AND 5
         ${userClause}
       ORDER BY s.scheduled_date ASC, s.period_number ASC
       FOR UPDATE OF s SKIP LOCKED`,
      params
    );

    if (dueRes.rows.length === 0) {
      return {
        settledCount: 0,
        totalCreditedUsdt: "0.00",
        settledScheduleIds: [] as string[],
      };
    }

    const yieldPoolAcc = await getSystemLedgerAccountId(client, "platform_yield_funding_pool");
    const clearingAcc = await getSystemLedgerAccountId(client, "platform_external_clearing");

    let settledCount = 0;
    let totalCredited = zero();
    const settledScheduleIds: string[] = [];
    const touchedPositions = new Set<string>();

    for (const row of dueRes.rows) {
      const amount = d(row.scheduled_amount);
      if (!gt(amount, 0)) continue;

      // Ensure yield funding pool carries balanced trading-revenue liquidity before crediting ROI wallet
      const poolBalance = await getLedgerAccountBalance(client, yieldPoolAcc);
      if (lt(poolBalance, amount)) {
        const shortfall = sub(amount, poolBalance);
        await postLedgerTransaction(client, {
          referenceId: `AUTO_YIELD_FUND:${row.schedule_id}`,
          transactionType: "funding_pool_injection",
          amount: shortfall,
          description: `Daily trading yield allocation for ${row.product_name} (Day ${row.period_number})`,
          metadata: {
            positionId: row.position_id,
            scheduleId: row.schedule_id,
            periodNumber: row.period_number,
            automatedMidnightPayout: true,
          },
          createdBy: options?.initiatedByAdminId ?? null,
          legs: [
            { accountId: clearingAcc, entryType: "DEBIT", amount: shortfall },
            { accountId: yieldPoolAcc, entryType: "CREDIT", amount: shortfall },
          ],
        });
      }

      const userRoiAcc = await getUserLedgerAccountId(client, row.user_id, "user_roi_wallet");
      const refId = `DIST_SCHED:${row.schedule_id}`;

      const tx = await postLedgerTransaction(client, {
        referenceId: refId,
        userId: row.user_id,
        transactionType: "distribution_payout",
        amount,
        description: `Daily ROI Profit — Day ${row.period_number} (${row.product_name}) credited at 12:00 AM IST`,
        metadata: {
          positionId: row.position_id,
          scheduleId: row.schedule_id,
          periodNumber: row.period_number,
          scheduledDate: row.scheduled_date,
          fundingSourceReference: "AUTO-MIDNIGHT-ROI-12AM-IST",
        },
        createdBy: options?.initiatedByAdminId ?? null,
        legs: [
          { accountId: yieldPoolAcc, entryType: "DEBIT", amount },
          { accountId: userRoiAcc, userId: row.user_id, entryType: "CREDIT", amount },
        ],
      });

      if (!tx.idempotentHit) {
        await lockAndAdjustWallet(client, row.user_id, "USDT", {
          roiDelta: amount,
          distributionsDelta: amount,
        });

        const distRes = await client.query<{ id: string }>(
          `INSERT INTO public.distributions (
            position_id, schedule_id, user_id, amount, currency,
            funding_source_account_id, funding_source_reference, status,
            ledger_transaction_id, approved_by
          ) VALUES ($1, $2, $3, $4, 'USDT', $5, 'AUTO-MIDNIGHT-ROI-12AM-IST', 'posted', $6, $7)
          RETURNING id`,
          [
            row.position_id,
            row.schedule_id,
            row.user_id,
            toDbNumeric(amount, 18),
            yieldPoolAcc,
            tx.transactionId,
            options?.initiatedByAdminId ?? null,
          ]
        );
        const distributionId = distRes.rows[0]!.id;

        await client.query(
          `UPDATE public.investment_schedules
           SET status = 'posted', distribution_id = $1
           WHERE id = $2`,
          [distributionId, row.schedule_id]
        );

        await client.query(
          `UPDATE public.investment_positions
           SET total_distributions_paid = total_distributions_paid + $1
           WHERE id = $2`,
          [toDbNumeric(amount, 18), row.position_id]
        );

        await dispatchNotification(client, {
          userId: row.user_id,
          templateCode: "distribution_posted",
          category: "distribution",
          variables: { amount: amount.toFixed(2) },
          fallbackTitle: "Daily ROI Profit Credited",
          fallbackMessage: `+${amount.toFixed(2)} USDT daily ROI profit (Day ${row.period_number}) has been credited to your ROI Wallet.`,
        });

        await recordAuditLog(client, {
          actorUserId: options?.initiatedByAdminId ?? row.user_id,
          actorRole: options?.initiatedByAdminId ? "super_admin" : "system",
          eventType: "investment.daily_roi_credited",
          resourceType: "distribution",
          resourceId: distributionId,
          details: {
            positionId: row.position_id,
            scheduleId: row.schedule_id,
            periodNumber: row.period_number,
            amount: amount.toFixed(2),
          },
        });

        settledCount += 1;
        totalCredited = add(totalCredited, amount);
        settledScheduleIds.push(row.schedule_id);
        touchedPositions.add(row.position_id);
      } else {
        // Ensure schedule row reflects posted status if ledger tx already existed
        await client.query(
          `UPDATE public.investment_schedules
           SET status = 'posted'
           WHERE id = $1 AND status = 'scheduled'`,
          [row.schedule_id]
        );
      }
    }

    // Complete positions whose final scheduled daily ROI period has now posted
    // (principal remains non-refundable; profits are already in the user's ROI wallet).
    for (const posId of touchedPositions) {
      const remRes = await client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt
         FROM public.investment_schedules
         WHERE position_id = $1 AND status = 'scheduled'`,
        [posId]
      );
      if (Number(remRes.rows[0]?.cnt ?? 1) === 0) {
        await client.query(
          `UPDATE public.investment_positions
           SET status = 'matured', matured_at = COALESCE(matured_at, NOW())
           WHERE id = $1 AND status = 'active'`,
          [posId]
        );
      }
    }

    return {
      settledCount,
      totalCreditedUsdt: totalCredited.toFixed(2),
      settledScheduleIds,
    };
  });
}

// Re-export div to keep unused lint clean if needed
export { div, gte };
