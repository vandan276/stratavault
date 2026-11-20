-- ============================================================================
-- Migration 0011: Normalize investment ROI payout schedules to midnight dates
-- ============================================================================
-- Aligns existing 'scheduled' investment_schedules dates cleanly to 00:00:00Z
-- so Mon-Fri payouts settle reliably at 12:00 AM midnight IST (Asia/Kolkata).

UPDATE public.investment_schedules
SET scheduled_date = date_trunc('day', scheduled_date AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
WHERE status = 'scheduled';
