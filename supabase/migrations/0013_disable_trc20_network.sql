-- ============================================================================
-- Migration 0013: Disable TRC20 (TRON) Network — BEP-20 (BSC) Only Policy
-- Permanently deactivates TRC20 across gateway tables, deposit addresses,
-- withdrawal allowlist entries, and public network settings while preserving
-- historical audit records intact.
-- ============================================================================

UPDATE public.crypto_networks
SET is_active = FALSE,
    updated_at = NOW()
WHERE code = 'TRC20';

UPDATE public.crypto_tokens
SET is_active = FALSE,
    updated_at = NOW()
WHERE network_code = 'TRC20';

UPDATE public.crypto_deposit_addresses
SET is_active = FALSE
WHERE network_code = 'TRC20' AND is_active = TRUE;

UPDATE public.wallet_addresses
SET is_active = FALSE,
    is_allowlisted = FALSE
WHERE network = 'TRC20' AND is_active = TRUE;

UPDATE public.platform_settings
SET setting_value = jsonb_set(
      setting_value - 'TRC20',
      '{BEP20,enabled}',
      'true'::jsonb,
      true
    ),
    updated_at = NOW()
WHERE setting_key = 'networks.usdt';
