-- ============================================================================
-- StrataVault Payment Audit Immutability Statement-Level Enforcement
-- Migration 0006: Ensure any UPDATE/DELETE on payment_audit_logs always raises
-- ============================================================================

DROP TRIGGER IF EXISTS trg_payment_audit_logs_immutable ON public.payment_audit_logs;

CREATE TRIGGER trg_payment_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.payment_audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION public.prevent_payment_audit_mutation();
