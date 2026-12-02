ALTER TABLE public.support_requests
  ADD COLUMN IF NOT EXISTS seller_at_fault boolean;

CREATE TABLE IF NOT EXISTS public.order_complaint_evidence (
  uuid uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id bigint NOT NULL REFERENCES public.support_requests(request_id),
  party text NOT NULL CHECK (party IN ('BUYER', 'SELLER')),
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 3),
  content_type text NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png')),
  image_bytes bytea NOT NULL CHECK (octet_length(image_bytes) BETWEEN 1 AND 5242880),
  UNIQUE (request_id, party, position)
);

ALTER TABLE public.order_complaint_evidence ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.reputation_penalties
  ADD COLUMN IF NOT EXISTS complaint_month date CHECK (extract(day FROM complaint_month) = 1),
  ADD COLUMN IF NOT EXISTS complaint_monthly_number integer CHECK (complaint_monthly_number >= 1),
  ADD COLUMN IF NOT EXISTS complaint_decision_source text CHECK (
    complaint_decision_source IN ('SELLER_ACCEPTED', 'SUPPORT_REVIEW', 'SUPPORT_TIMEOUT')
  ),
  ADD COLUMN IF NOT EXISTS complaint_penalty_points smallint CHECK (
    complaint_penalty_points = CASE complaint_monthly_number WHEN 1 THEN 5 WHEN 2 THEN 15 ELSE 30 END
  ),
  ADD COLUMN IF NOT EXISTS complaint_score_before numeric(5,2) CHECK (complaint_score_before BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS complaint_score_after numeric(5,2) CHECK (
    complaint_score_after = greatest(complaint_score_before - complaint_penalty_points, 0)
  );

CREATE UNIQUE INDEX IF NOT EXISTS reputation_penalties_order_complaint_uq
  ON public.reputation_penalties (reference_id)
  WHERE penalty_type = 'SELLER_ORDER_COMPLAINT' AND reference_type = 'SUPPORT_REQUEST';

CREATE UNIQUE INDEX IF NOT EXISTS reputation_penalties_seller_month_number_uq
  ON public.reputation_penalties (user_id, complaint_month, complaint_monthly_number)
  WHERE penalty_type = 'SELLER_ORDER_COMPLAINT' AND reference_type = 'SUPPORT_REQUEST';

CREATE INDEX IF NOT EXISTS seller_complaint_violations_month_order_idx
  ON public.reputation_penalties (complaint_month, created_at DESC, penalty_id DESC)
  WHERE penalty_type = 'SELLER_ORDER_COMPLAINT' AND reference_type = 'SUPPORT_REQUEST';
