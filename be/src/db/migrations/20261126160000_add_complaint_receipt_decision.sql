ALTER TABLE public.support_requests
  ADD COLUMN IF NOT EXISTS allow_receipt_confirmation boolean;
