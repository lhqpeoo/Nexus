BEGIN;

CREATE TABLE IF NOT EXISTS public.product_reviews (
  review_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id bigint NOT NULL REFERENCES public.products(product_id),
  buyer_id bigint NOT NULL REFERENCES public.users(user_id),
  order_id bigint NOT NULL REFERENCES public.orders(order_id),
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  review_text text CHECK (review_text IS NULL OR char_length(review_text) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ux_product_reviews_order_product UNIQUE (order_id, product_id)
);

CREATE INDEX IF NOT EXISTS ix_product_reviews_product_created
  ON public.product_reviews (product_id, created_at DESC, review_id DESC);

CREATE TABLE IF NOT EXISTS public.product_verifications (
  verification_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id bigint NOT NULL REFERENCES public.products(product_id),
  issuing_organization text NOT NULL CHECK (char_length(btrim(issuing_organization)) BETWEEN 1 AND 200),
  certificate_number text NOT NULL CHECK (char_length(btrim(certificate_number)) BETWEEN 1 AND 120),
  result text NOT NULL CHECK (result IN ('AUTHENTIC', 'NOT_AUTHENTIC', 'INCONCLUSIVE')),
  inspected_at timestamptz NOT NULL,
  document_url text NOT NULL CHECK (document_url ~* '^https://'),
  created_by bigint NOT NULL REFERENCES public.users(user_id),
  updated_by bigint NOT NULL REFERENCES public.users(user_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_product_verifications_product_created
  ON public.product_verifications (product_id, created_at DESC, verification_id DESC);

COMMIT;
