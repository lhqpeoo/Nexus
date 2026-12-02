-- PostgreSQL runtime only; SQL Server v3 baseline remains immutable.
-- Reviewed against public.password_reset_tokens metadata on 2026-10-16.
-- Apply only after owner approves this exact script and the target environment.
-- Existing reset rows remain historical; only newly issued OTP rows are accepted.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE public.password_reset_tokens
  ADD COLUMN IF NOT EXISTS otp_hash varchar(64) CHECK (otp_hash ~ '^[a-f0-9]{64}$'),
  ADD COLUMN IF NOT EXISTS failed_attempts smallint NOT NULL DEFAULT 0 CHECK (failed_attempts BETWEEN 0 AND 5),
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_password_reset_user_created
  ON public.password_reset_tokens(user_id,created_at DESC,reset_id DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_password_reset_active_otp
  ON public.password_reset_tokens(user_id)
  WHERE otp_hash IS NOT NULL AND used_at IS NULL AND revoked_at IS NULL;

COMMIT;
