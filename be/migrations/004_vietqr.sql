BEGIN;

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS user_id bigint,
  ADD COLUMN IF NOT EXISTS transfer_content varchar(120),
  ADD COLUMN IF NOT EXISTS paid_at timestamptz,
  ADD COLUMN IF NOT EXISTS expires_at timestamptz;

UPDATE public.payments pay
SET user_id = ord.buyer_id
FROM public.orders ord
WHERE ord.order_id = pay.order_id
  AND (pay.user_id IS NULL OR pay.user_id = 0);

ALTER TABLE public.payments
  ALTER COLUMN user_id SET NOT NULL,
  ALTER COLUMN user_id DROP DEFAULT;

CREATE UNIQUE INDEX IF NOT EXISTS ux_payments_transfer_content
  ON public.payments (transfer_content)
  WHERE transfer_content IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.payment_logs (
  log_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  gateway varchar(40) NOT NULL,
  raw_data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;
