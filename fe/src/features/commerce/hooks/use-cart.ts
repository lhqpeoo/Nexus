import { createContext, useContext, useSyncExternalStore } from "react"
import type { CartController } from "./cart-controller"

export const CartContext = createContext<CartController | null>(null)

export function useCartController(): CartController {
  const controller = useContext(CartContext)
  if (!controller) throw new Error("CartProvider required")
  return controller
}

/** Header and page subscribe to the same authenticated cart snapshot. */
export function useCart() {
  const controller = useCartController()
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  )
  return {
    ...state,
    canCheckout:
      state.status === "ready" &&
      !state.error &&
      !state.isMutating &&
      !state.isRefreshing &&
      !!state.cart?.items.some(
        item => item.availability === "AVAILABLE" && item.quantity <= item.maxQuantity,
      ),
    reload: controller.reload,
    updateCart: controller.updateCart,
    validateCheckout: controller.validateCheckout,
    dismissNotice: controller.dismissNotice,
  }
}
