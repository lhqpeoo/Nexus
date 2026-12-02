ALTER TABLE public.order_rating_images
  DROP CONSTRAINT IF EXISTS order_rating_images_image_bytes_check,
  ADD CONSTRAINT order_rating_images_image_bytes_check
    CHECK (octet_length(image_bytes) BETWEEN 1 AND 5242880);
