CREATE TABLE IF NOT EXISTS public.order_rating_images (
  uuid uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rating_id bigint NOT NULL REFERENCES public.ratings(rating_id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position BETWEEN 1 AND 3),
  content_type text NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  image_bytes bytea NOT NULL CHECK (octet_length(image_bytes) BETWEEN 1 AND 3145728),
  UNIQUE (rating_id, position)
);

ALTER TABLE public.order_rating_images ENABLE ROW LEVEL SECURITY;
