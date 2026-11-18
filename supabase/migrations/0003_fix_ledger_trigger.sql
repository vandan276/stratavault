-- ============================================================================
-- Migration 0003: Split deferred ledger balance check into table-specific
-- trigger functions to avoid PL/pgSQL record field resolution across tables.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.check_ledger_tx_balance(v_tx_id UUID)
RETURNS VOID AS $$
DECLARE
  v_count INTEGER;
  v_debits NUMERIC(36, 18);
  v_credits NUMERIC(36, 18);
BEGIN
  SELECT
    COUNT(*),
    COALESCE(SUM(CASE WHEN entry_type = 'DEBIT' THEN amount ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN entry_type = 'CREDIT' THEN amount ELSE 0 END), 0)
  INTO v_count, v_debits, v_credits
  FROM public.ledger_entries
  WHERE transaction_id = v_tx_id;

  IF v_count < 2 THEN
    RAISE EXCEPTION 'Ledger transaction % must have at least 2 entries (found %).', v_tx_id, v_count;
  END IF;

  IF v_debits <= 0 OR v_debits <> v_credits THEN
    RAISE EXCEPTION 'Unbalanced ledger transaction %: debits=% credits=%', v_tx_id, v_debits, v_credits;
  END IF;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.verify_ledger_tx_balanced_fn()
RETURNS TRIGGER AS $$
BEGIN
  PERFORM public.check_ledger_tx_balance(NEW.id);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.verify_ledger_entry_balanced_fn()
RETURNS TRIGGER AS $$
BEGIN
  PERFORM public.check_ledger_tx_balance(NEW.transaction_id);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ledger_tx_balanced ON public.ledger_transactions;
DROP TRIGGER IF EXISTS trg_ledger_entry_balanced ON public.ledger_entries;

CREATE CONSTRAINT TRIGGER trg_ledger_tx_balanced
  AFTER INSERT ON public.ledger_transactions
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.verify_ledger_tx_balanced_fn();

CREATE CONSTRAINT TRIGGER trg_ledger_entry_balanced
  AFTER INSERT ON public.ledger_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.verify_ledger_entry_balanced_fn();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stratavault_app') THEN
    GRANT EXECUTE ON FUNCTION public.check_ledger_tx_balance(UUID) TO stratavault_app;
    GRANT EXECUTE ON FUNCTION public.verify_ledger_tx_balanced_fn() TO stratavault_app;
    GRANT EXECUTE ON FUNCTION public.verify_ledger_entry_balanced_fn() TO stratavault_app;
  END IF;
END $$;
