import { ApiError } from "../api/client"
import { mockCatalogProducts } from '../features/catalog/services/catalog-mock-data'
import type {
  Cart,
  CartApi,
  CartItem,
} from "../features/commerce/types/cart-types"

export const CART_DEMO_SKU_ID = "SKU-LEICA-M11-BLACK"
const products: Omit<CartItem, "cartItemId" | "quantity" | "lineTotal">[] = [
  {
    skuId: CART_DEMO_SKU_ID,
    productId: "SP-LCM11-B",
    name: "Leica M11 Rangefinder Body Black",
    brand: "LEICA CAMERA SYSTEM",
    sellerName: "Artemis Studio",
    imageUrl: "https://images.unsplash.com/photo-1563441846967-d5c0d86b20a6?auto=format&fit=crop&w=240&q=80",
    variantLabel: "Body · Đen",
    maxQuantity: 5,
    availability: "AVAILABLE",
    unavailableReason: null,
    unitPrice: "195000000",
  },
  {
    skuId: "SKU-SONY-A7RV",
    productId: "SP-SNY-A7R5",
    name: "Sony Alpha 7R V Full-Frame Mirrorless",
    brand: "SONY CAMERA",
    sellerName: "Tokyo Camera VN",
    imageUrl: "https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=240&q=80",
    variantLabel: "Body · Đen",
    maxQuantity: 8,
    availability: "AVAILABLE",
    unavailableReason: null,
    unitPrice: "89990000",
  },
  {
    skuId: "SKU-IPHONE16-512",
    productId: "SP-IP16-512",
    name: "iPhone 16 Pro Max 512GB",
    brand: "APPLE VIỆT NAM",
    sellerName: "Apple Official",
    imageUrl: "https://images.unsplash.com/photo-1592750475338-74b7b21085ab?auto=format&fit=crop&w=240&q=80",
    variantLabel: "512GB · Titan tự nhiên",
    maxQuantity: 10,
    availability: "AVAILABLE",
    unavailableReason: null,
    unitPrice: "34990000",
  },
]

export interface CartMockOptions {
  empty?: boolean
  unavailable?: boolean
  latencyMs?: number
}

/** In-memory fake SERVER. Money arithmetic is confined to this API simulator. */
export function createMockCartApi(options: CartMockOptions = {}): CartApi {
  let revision = 1
  let nextItem = 4
  let items: CartItem[] = options.empty
    ? []
    : products.map((product, index) => ({
        ...product,
        cartItemId: `cart-item-${index + 1}`,
        quantity: 1,
        lineTotal: product.unitPrice,
        ...(options.unavailable && index === 0
          ? {
              availability: "OUT_OF_STOCK" as const,
              maxQuantity: 0,
              unavailableReason: "Sản phẩm tạm hết hàng.",
            }
          : {}),
      }))

  const snapshot = (): Cart => {
    const lines = items.map((item) => ({
      ...item,
      lineTotal: String(BigInt(item.unitPrice) * BigInt(item.quantity)),
    }))
    const subtotal = String(
      lines.reduce((sum, item) => sum + BigInt(item.lineTotal), 0n),
    )
    return {
      cartId: "cart-demo",
      revision,
      currency: "VND",
      items: lines,
      itemCount: lines.length,
      totalQuantity: lines.reduce((sum, item) => sum + item.quantity, 0),
      subtotal,
      tax: null,
      discount: null,
      shippingFee: null,
      totalAmount: subtotal,
      checkoutAllowed:
        lines.length > 0 &&
        lines.every(
          (item) =>
            item.availability === "AVAILABLE" &&
            item.quantity <= item.maxQuantity,
        ),
    }
  }

  const wait = (signal?: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException("Aborted", "AbortError"))
        return
      }
      const onAbort = () => {
        clearTimeout(timer)
        reject(new DOMException("Aborted", "AbortError"))
      }
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", onAbort)
        resolve()
      }, options.latencyMs ?? 180)
      signal?.addEventListener("abort", onAbort, { once: true })
    })

  const assertQuantity = (
    item: Pick<CartItem, "maxQuantity" | "availability">,
    quantity: number,
  ) => {
    if (!Number.isSafeInteger(quantity) || quantity < 1)
      throw new ApiError(400, "INVALID_QUANTITY", "Số lượng không hợp lệ.")
    if (item.availability !== "AVAILABLE")
      throw new ApiError(409, "SKU_UNAVAILABLE", "Sản phẩm hiện không thể mua.")
    if (quantity > item.maxQuantity)
      throw new ApiError(
        409,
        "INSUFFICIENT_STOCK",
        `Chỉ còn tối đa ${item.maxQuantity} sản phẩm.`,
      )
  }

  return {
    async get(signal) {
      await wait(signal)
      return snapshot()
    },
    async add(skuId, quantity, signal) {
      await wait(signal)
      const catalogProduct = mockCatalogProducts.find(product => product.skus.some(sku => sku.skuId === skuId))
      const catalogSku = catalogProduct?.skus.find(sku => sku.skuId === skuId)
      const product = products.find((item) => item.skuId === skuId) ?? (catalogProduct && catalogSku ? {
        skuId, productId: catalogProduct.productId, name: catalogProduct.productName,
        brand: catalogProduct.brand ?? '', sellerName: catalogProduct.sellerName,
        imageUrl: catalogProduct.primaryImageUrl, variantLabel: catalogSku.variantName,
        maxQuantity: catalogSku.availableQuantity, availability: catalogSku.status === 'ACTIVE' ? 'AVAILABLE' as const : 'UNAVAILABLE' as const,
        unavailableReason: null, unitPrice: String(catalogSku.price).replace(/\.0+$/, ''),
      } : undefined)
      if (!product)
        throw new ApiError(404, "SKU_NOT_FOUND", "Không tìm thấy sản phẩm.")
      const existing = items.find((item) => item.skuId === skuId)
      const nextQuantity = (existing?.quantity ?? 0) + quantity
      assertQuantity(existing ?? product, quantity)
      assertQuantity(existing ?? product, nextQuantity)
      if (existing)
        items = items.map((item) =>
          item === existing ? { ...item, quantity: nextQuantity } : item,
        )
      else
        items = [
          ...items,
          {
            ...product,
            cartItemId: `cart-item-${nextItem++}`,
            quantity,
            lineTotal: product.unitPrice,
          },
        ]
      revision++
      return snapshot()
    },
    async update(cartItemId, quantity, signal) {
      await wait(signal)
      const item = items.find((line) => line.cartItemId === cartItemId)
      if (!item)
        throw new ApiError(
          404,
          "CART_ITEM_NOT_FOUND",
          "Sản phẩm không còn trong giỏ hàng.",
        )
      assertQuantity(item, quantity)
      items = items.map((line) =>
        line === item ? { ...line, quantity } : line,
      )
      revision++
      return snapshot()
    },
    async remove(cartItemId, signal) {
      await wait(signal)
      items = items.filter((item) => item.cartItemId !== cartItemId)
      revision++
      return snapshot()
    },
  }
}
