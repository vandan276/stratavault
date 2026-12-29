-- ============================================================================
-- Migration 0018: Close the 7% daily / 20-day / 10-50,000 USDT plan to new money.
--   Pauses only. The product row, positions and schedules are untouched, so
--   existing holders keep their scheduled payouts and maturity.
--   Premier (5,010-10,000 USDT) is not matched.
-- ============================================================================

UPDATE public.investment_products
SET status = 'paused', is_active = FALSE
WHERE proposed_rate_percent = 7
  AND duration_days = 20
  AND minimum_investment = 10
  AND maximum_investment = 50000
  AND status = 'active';
