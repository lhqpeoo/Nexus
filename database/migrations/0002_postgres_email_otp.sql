-- OTP verification replaces email links. Existing links cannot verify via the new API.
-- Nullable digest keeps historical verification rows intact; request a new OTP.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
ALTER TABLE public.email_verification_tokens
  ADD COLUMN IF NOT EXISTS otp_hash varchar(64) CHECK (otp_hash ~ '^[a-f0-9]{64}$'),
  ADD COLUMN IF NOT EXISTS failed_attempts smallint NOT NULL DEFAULT 0 CHECK (failed_attempts BETWEEN 0 AND 5);
COMMIT;
