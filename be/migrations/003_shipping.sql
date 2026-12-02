BEGIN;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS shipping_method text NOT NULL DEFAULT 'GHN';

UPDATE public.orders
SET shipping_method = CASE
  WHEN shipping_address_snapshot::jsonb->>'shippingMethod' = 'GHTK' THEN 'GHTK'
  ELSE 'GHN'
END
WHERE left(btrim(shipping_address_snapshot::text), 1) = '{';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ck_orders_shipping_method'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT ck_orders_shipping_method CHECK (shipping_method IN ('GHN', 'GHTK'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.shipments (
  shipment_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  uuid uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  shipment_code text NOT NULL UNIQUE,
  order_id bigint NOT NULL REFERENCES public.orders(order_id),
  warehouse_id bigint,
  carrier_code text NOT NULL CHECK (carrier_code IN ('GHN', 'GHTK')),
  service_type text NOT NULL,
  tracking_number text NOT NULL UNIQUE,
  shipping_fee numeric(18, 2) NOT NULL CHECK (shipping_fee >= 0),
  status text NOT NULL CHECK (status IN ('READY_FOR_PICKUP', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED', 'FAILED', 'RETURNED', 'CANCELLED')),
  order_status_before_shipping text NOT NULL,
  estimated_delivery_at timestamptz NOT NULL,
  shipped_at timestamptz,
  delivered_at timestamptz,
  recipient_snapshot jsonb NOT NULL,
  idempotency_key text,
  failure_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.shipment_status_history (
  shipment_history_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  uuid uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  shipment_id bigint NOT NULL REFERENCES public.shipments(shipment_id) ON DELETE CASCADE,
  carrier_status text,
  internal_status text NOT NULL,
  description text NOT NULL,
  location text,
  event_key text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_shipment_status_history_event UNIQUE (shipment_id, event_key)
);

ALTER TABLE public.shipments
  ADD COLUMN IF NOT EXISTS uuid uuid,
  ADD COLUMN IF NOT EXISTS warehouse_id bigint,
  ADD COLUMN IF NOT EXISTS order_status_before_shipping text,
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS failure_reason text;

ALTER TABLE public.shipments ALTER COLUMN warehouse_id DROP NOT NULL;

UPDATE public.shipments SET uuid = gen_random_uuid() WHERE uuid IS NULL;
ALTER TABLE public.shipments
  ALTER COLUMN uuid SET DEFAULT gen_random_uuid(),
  ALTER COLUMN uuid SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.shipments'::regclass
      AND contype = 'u'
      AND pg_get_constraintdef(oid) = 'UNIQUE (uuid)'
  ) THEN
    ALTER TABLE public.shipments ADD CONSTRAINT uq_shipments_uuid UNIQUE (uuid);
  END IF;
END $$;

UPDATE public.shipments s
SET order_status_before_shipping = COALESCE(o.status, 'PROCESSING')
FROM public.orders o
WHERE o.order_id = s.order_id
  AND s.order_status_before_shipping IS NULL;

ALTER TABLE public.shipments
  ALTER COLUMN order_status_before_shipping SET DEFAULT 'PROCESSING',
  ALTER COLUMN order_status_before_shipping SET NOT NULL;

ALTER TABLE public.shipment_status_history
  ADD COLUMN IF NOT EXISTS uuid uuid,
  ADD COLUMN IF NOT EXISTS carrier_status text,
  ADD COLUMN IF NOT EXISTS internal_status text,
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS location text,
  ADD COLUMN IF NOT EXISTS event_key text,
  ADD COLUMN IF NOT EXISTS occurred_at timestamptz,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

UPDATE public.shipment_status_history SET uuid = gen_random_uuid() WHERE uuid IS NULL;
ALTER TABLE public.shipment_status_history
  ALTER COLUMN uuid SET DEFAULT gen_random_uuid(),
  ALTER COLUMN uuid SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.shipment_status_history'::regclass
      AND contype = 'u'
      AND pg_get_constraintdef(oid) = 'UNIQUE (uuid)'
  ) THEN
    ALTER TABLE public.shipment_status_history ADD CONSTRAINT uq_shipment_history_uuid UNIQUE (uuid);
  END IF;
END $$;

UPDATE public.shipments
SET status = 'READY_FOR_PICKUP'
WHERE status IN ('PENDING', 'PREPARING');

UPDATE public.shipments
SET status = 'IN_TRANSIT'
WHERE status IN ('SHIPPING', 'Đang giao hàng');

UPDATE public.shipment_status_history
SET internal_status = 'READY_FOR_PICKUP'
WHERE internal_status IN ('PENDING', 'PREPARING');

UPDATE public.shipment_status_history
SET internal_status = 'IN_TRANSIT'
WHERE internal_status IN ('SHIPPING', 'Đang giao hàng');

UPDATE public.shipment_status_history
SET event_key = 'legacy-' || shipment_history_id::text
WHERE event_key IS NULL;

UPDATE public.shipment_status_history
SET description = 'Trạng thái vận đơn được ghi nhận trước khi tích hợp MVP.'
WHERE description IS NULL;

UPDATE public.shipment_status_history
SET occurred_at = COALESCE(occurred_at, created_at, NOW())
WHERE occurred_at IS NULL;

ALTER TABLE public.shipment_status_history
  ALTER COLUMN event_key SET NOT NULL,
  ALTER COLUMN description SET NOT NULL,
  ALTER COLUMN occurred_at SET DEFAULT now(),
  ALTER COLUMN occurred_at SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.shipment_status_history'::regclass
      AND conname = 'uq_shipment_status_history_event'
  ) THEN
    ALTER TABLE public.shipment_status_history
      ADD CONSTRAINT uq_shipment_status_history_event UNIQUE (shipment_id, event_key);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS ux_shipments_active_order
  ON public.shipments (order_id)
  WHERE status <> 'CANCELLED';
CREATE UNIQUE INDEX IF NOT EXISTS ux_shipments_order_idempotency
  ON public.shipments (order_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
DROP INDEX IF EXISTS public.ux_shipments_uuid;
DROP INDEX IF EXISTS public.ux_shipment_status_history_uuid;
CREATE INDEX IF NOT EXISTS ix_shipments_status_created
  ON public.shipments (status, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_shipment_history_shipment_time
  ON public.shipment_status_history (shipment_id, occurred_at DESC);

COMMIT;