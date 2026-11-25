-- ============================================================================
-- Migration 0016: Allow Super Admin Authorized Ledger Transaction Deletion
-- Preserves strict immutability for all normal UPDATE/DELETE queries; permits
-- DELETE ONLY inside a transaction that explicitly sets:
--   SET LOCAL app.allow_superadmin_ledger_delete = 'true'
-- ============================================================================

CREATE OR REPLACE FUNCTION public.prevent_ledger_entry_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND current_setting('app.allow_superadmin_ledger_delete', true) = 'true' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Ledger entries are strictly immutable. Create a reversal or adjustment transaction instead.';
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.protect_ledger_transaction_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF current_setting('app.allow_superadmin_ledger_delete', true) = 'true' THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Ledger transactions cannot be deleted.';
  END IF;
  IF OLD.reference_id <> NEW.reference_id
     OR OLD.transaction_type <> NEW.transaction_type
     OR OLD.currency <> NEW.currency
     OR OLD.amount <> NEW.amount
     OR OLD.user_id IS DISTINCT FROM NEW.user_id THEN
    RAISE EXCEPTION 'Ledger transaction core fields are immutable; only status transition to reversed is allowed.';
  END IF;
  IF OLD.status = 'reversed' AND NEW.status <> 'reversed' THEN
    RAISE EXCEPTION 'Reversed ledger transaction cannot be un-reversed.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
