import { useCartController } from "./use-cart"

export function useCartActions() {
  const controller = useCartController()
  return {
    addItem: controller.addItem,
    setQuantity: controller.setQuantity,
    removeItem: controller.removeItem,
    clearCart: controller.clearCart,
    removeItemsBySkuIds: controller.removeItemsBySkuIds,
  }
}
