// The item name and amounts come from the purchase. The thumbnail and
// public catalog link reflect what is currently available.
export const buyerOrderItemsProjection = `COALESCE((
  SELECT jsonb_agg(jsonb_build_object(
    'orderItemId', item.uuid::text,
    'productId', CASE WHEN product.status = 'ACTIVE' AND product.deleted_at IS NULL THEN product.uuid::text END,
    'productName', item.product_name_snapshot,
    'quantity', item.quantity,
    'unitPrice', item.unit_price,
    'lineSubtotal', item.line_subtotal,
    'imageUrl', image.image_url
  ) ORDER BY item.order_item_id)
  FROM public.order_items item
  LEFT JOIN public.products product ON product.product_id = item.product_id
  LEFT JOIN LATERAL (
    SELECT pi.image_url
    FROM public.product_images pi
    WHERE pi.product_id = item.product_id
    ORDER BY (pi.is_primary IS TRUE) DESC, COALESCE(pi.sort_order, 0), pi.image_id
    LIMIT 1
  ) image ON true
  WHERE item.order_id = o.order_id
), '[]'::jsonb) AS items`;
