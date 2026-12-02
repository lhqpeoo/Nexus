BEGIN;

ALTER TABLE public.user_addresses
  ADD COLUMN IF NOT EXISTS ward text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS district text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS province text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS postal_code text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS country text NOT NULL DEFAULT 'Vietnam';

CREATE TABLE IF NOT EXISTS public.orders (
  order_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_code text NOT NULL UNIQUE,
  buyer_id bigint NOT NULL REFERENCES public.users(user_id),
  seller_id bigint NOT NULL REFERENCES public.users(user_id),
  promotion_id bigint,
  auction_id bigint,
  checkout_id bigint,
  source_type text NOT NULL DEFAULT 'CART',
  status text NOT NULL DEFAULT 'PENDING_PAYMENT',
  currency text NOT NULL DEFAULT 'VND',
  subtotal numeric(18, 2) NOT NULL,
  discount_amount numeric(18, 2) NOT NULL DEFAULT 0,
  tax_amount numeric(18, 2) NOT NULL DEFAULT 0,
  shipping_fee numeric(18, 2) NOT NULL,
  total_amount numeric(18, 2) NOT NULL,
  shipping_recipient text NOT NULL,
  shipping_phone text NOT NULL,
  shipping_address_snapshot jsonb NOT NULL,
  idempotency_key text NOT NULL,
  paid_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.order_items (
  order_item_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id bigint NOT NULL REFERENCES public.orders(order_id),
  product_id bigint NOT NULL REFERENCES public.products(product_id),
  sku_id bigint NOT NULL REFERENCES public.product_skus(sku_id),
  product_name_snapshot text NOT NULL,
  sku_code_snapshot text NOT NULL,
  attributes_snapshot jsonb,
  unit_price numeric(18, 2) NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  line_subtotal numeric(18, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.order_status_history (
  history_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id bigint NOT NULL REFERENCES public.orders(order_id),
  changed_by bigint REFERENCES public.users(user_id),
  old_status text,
  new_status text NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payments (
  payment_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id bigint NOT NULL REFERENCES public.orders(order_id),
  provider text NOT NULL,
  provider_payment_id text,
  payment_method text NOT NULL,
  amount numeric(18, 2) NOT NULL CHECK (amount > 0),
  currency text NOT NULL DEFAULT 'VND',
  status text NOT NULL DEFAULT 'PENDING',
  idempotency_key text NOT NULL,
  provider_response jsonb,
  initiated_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payment_callbacks (
  callback_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  payment_id bigint NOT NULL REFERENCES public.payments(payment_id),
  provider text NOT NULL,
  provider_event_id text NOT NULL,
  event_type text NOT NULL,
  payload_sanitized jsonb NOT NULL,
  signature_valid boolean NOT NULL,
  processing_status text NOT NULL,
  error_message text,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

DO $$
DECLARE
  check_constraint record;
BEGIN
  FOR check_constraint IN
    SELECT conname, conrelid::regclass AS table_name
    FROM pg_constraint
    WHERE contype = 'c'
      AND conrelid IN (
        'public.orders'::regclass,
        'public.payments'::regclass,
        'public.order_status_history'::regclass
      )
      AND (
        pg_get_constraintdef(oid) ILIKE '%status%'
        OR (conrelid = 'public.payments'::regclass AND (
          pg_get_constraintdef(oid) ILIKE '%provider%'
          OR pg_get_constraintdef(oid) ILIKE '%payment_method%'
        ))
      )
  LOOP
    EXECUTE format(
      'ALTER TABLE %s DROP CONSTRAINT %I',
      check_constraint.table_name,
      check_constraint.conname
    );
  END LOOP;
END $$;

ALTER TABLE public.orders
  ALTER COLUMN status DROP DEFAULT;
ALTER TABLE public.payments
  ALTER COLUMN provider DROP DEFAULT,
  ALTER COLUMN payment_method DROP DEFAULT,
  ALTER COLUMN status DROP DEFAULT;

ALTER TABLE public.orders
  ALTER COLUMN status TYPE text USING status::text;
ALTER TABLE public.payments
  ALTER COLUMN provider TYPE text USING provider::text,
  ALTER COLUMN payment_method TYPE text USING payment_method::text,
  ALTER COLUMN status TYPE text USING status::text;
ALTER TABLE public.order_status_history
  ALTER COLUMN old_status TYPE text USING old_status::text,
  ALTER COLUMN new_status TYPE text USING new_status::text;
ALTER TABLE public.payment_callbacks
  ALTER COLUMN provider TYPE text USING provider::text;

ALTER TABLE public.orders
  ALTER COLUMN status SET DEFAULT 'PENDING_PAYMENT';
ALTER TABLE public.payments
  ALTER COLUMN status SET DEFAULT 'PENDING';

CREATE UNIQUE INDEX IF NOT EXISTS ux_orders_buyer_idempotency_seller
  ON public.orders (buyer_id, idempotency_key, seller_id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_payment_callbacks_provider_event
  ON public.payment_callbacks (provider, provider_event_id);
CREATE INDEX IF NOT EXISTS ix_user_addresses_user_default
  ON public.user_addresses (user_id, is_default DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_orders_buyer_created
  ON public.orders (buyer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_payments_order
  ON public.payments (order_id, payment_id DESC);

COMMIT;
