ALTER TABLE public.support_requests
  ADD COLUMN IF NOT EXISTS seller_response_due_at timestamptz;

UPDATE public.support_requests
SET seller_response_due_at = (updated_at AT TIME ZONE 'UTC') + INTERVAL '24 hours'
WHERE order_id IS NOT NULL AND status = 'WAITING_SELLER' AND seller_response_due_at IS NULL;
