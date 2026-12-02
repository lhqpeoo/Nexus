import { useCart } from "../hooks/use-cart"
import { tailwindClasses } from "../../../styles/tailwind-variants"

export function CartBadge() {
  const { cart, draftQuantities, removingItemIds } = useCart()
  const itemCount = cart?.items.reduce((total, item) => total + (removingItemIds.includes(item.cartItemId) ? 0 : draftQuantities[item.cartItemId] ?? item.quantity), 0) ?? 0
  return cart ? <span aria-label={`${itemCount} sản phẩm trong giỏ`} aria-live="polite" className={itemCount > 0 ? tailwindClasses("header-count-badge") : "sr-only"}>{itemCount > 99 ? '99+' : itemCount}</span> : null
}
