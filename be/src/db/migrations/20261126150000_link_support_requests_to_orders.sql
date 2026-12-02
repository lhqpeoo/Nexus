ALTER TABLE public.support_requests
  ADD COLUMN IF NOT EXISTS order_id bigint REFERENCES public.orders(order_id);

CREATE UNIQUE INDEX IF NOT EXISTS support_requests_order_requester_uq
  ON public.support_requests (order_id, requester_id)
  WHERE order_id IS NOT NULL;
