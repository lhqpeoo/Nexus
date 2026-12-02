ALTER TABLE public.support_requests
  ADD COLUMN IF NOT EXISTS seller_agrees boolean;
