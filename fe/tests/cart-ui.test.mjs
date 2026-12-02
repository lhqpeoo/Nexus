import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { PassThrough } from "node:stream"
import { setTimeout as delay } from "node:timers/promises"
import { createElement, Fragment } from "react"
import { renderToPipeableStream, renderToStaticMarkup } from "react-dom/server"
import { createServer } from "vite"

let server, CartController, createMockCartApi, CartContext, CartPage, CartSummary, CartBadge, CartAddItemDummy, CartAddButton, AppRoutes, NotificationProvider, BuyerRoutePage, CheckoutResultPage, getBuyerOrders, saveBuyerOrders, filterBuyerOrders, getOrderStatusPresentation, BuyerOrderDetail, formatCurrency
let ChatProvider
before(async () => {
  server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false }, esbuild: { jsx: "automatic" }, plugins: [{
    name: "cart-ui-auth-fixture",
    resolveId(source) { if (source === "react-router-dom") return "\0cart-ui-router-fixture" },
    load(id) { if (id === "\0cart-ui-router-fixture") return 'import { createElement } from "react"; export const Link = ({ to, children, ...props }) => createElement("a", { ...props, href: to }, children); export const useNavigate = () => () => {}; export const useParams = () => ({})' },
    transform(source, id) { if (id.endsWith("/src/context/AuthContext.tsx")) return "export function useAuth() { return globalThis.cartUiAuth }" },
  }] })
  ;({ CartController } = await server.ssrLoadModule("/src/features/commerce/hooks/cart-controller.ts"))
  ;({ createMockCartApi } = await server.ssrLoadModule("/src/mocks/cart.ts"))
  ;({ CartContext } = await server.ssrLoadModule("/src/features/commerce/hooks/use-cart.ts"))
  ;({ CartPage } = await server.ssrLoadModule("/src/features/commerce/components/CartPage.tsx"))
  ;({ CartSummary } = await server.ssrLoadModule("/src/features/commerce/components/CartSummary.tsx"))
  ;({ formatCurrency } = await server.ssrLoadModule("/src/utils/currency.ts"))
  ;({ CartBadge } = await server.ssrLoadModule("/src/features/commerce/components/CartBadge.tsx"))
  ;({ CartAddItemDummy } = await server.ssrLoadModule("/src/features/commerce/components/CartAddItemDummy.tsx"))
  ;({ CartAddButton } = await server.ssrLoadModule("/src/features/commerce/components/CartAddButton.tsx"))
  ;({ AppRoutes } = await server.ssrLoadModule("/src/routes/AppRoutes.tsx"))
  ;({ NotificationProvider } = await server.ssrLoadModule("/src/features/notifications/context/NotificationContext.tsx"))
  ;({ ChatProvider } = await server.ssrLoadModule("/src/features/chat/context/ChatContext.tsx"))
  ;({ BuyerRoutePage } = await server.ssrLoadModule("/src/pages/user/BuyerRoutePage.tsx"))
  ;({ CheckoutResultPage } = await server.ssrLoadModule("/src/features/checkout/components/CheckoutResultPage.tsx"))
  ;({ getBuyerOrders, saveBuyerOrders } = await server.ssrLoadModule("/src/features/checkout/services/buyer-orders-store.ts"))
  ;({ filterBuyerOrders, getOrderStatusPresentation } = await server.ssrLoadModule("/src/features/checkout/components/BuyerOrdersPage.tsx"))
  ;({ BuyerOrderDetail } = await server.ssrLoadModule("/src/features/checkout/components/BuyerOrderDetail.tsx"))
})
after(async () => { await server?.close() })

function render(controller, props) {
  return renderToStaticMarkup(createElement(CartContext.Provider, { value: controller }, createElement(Fragment, null,
    createElement(CartBadge), createElement(CartPage, props), createElement(CartAddItemDummy, { skuId: "SKU-LEICA-M11-BLACK" }),
  )))
}

const checkoutDisabled = html => (html.match(/<button\b[^>]*disabled=""[^>]*>[\s\S]*?<\/button>/g) ?? []).some(button => button.includes("Tiến hành thanh toán"))
const testWindow = hash => ({ location: { hash }, history: { replaceState() {}, pushState() {} } })

function renderRoute(element) {
  return new Promise((resolve, reject) => {
    const output = new PassThrough().setEncoding("utf8")
    let html = ""
    output.on("data", chunk => { html += chunk })
    output.on("end", () => resolve(html))
    output.on("error", reject)
    const stream = renderToPipeableStream(element, {
      onAllReady: () => stream.pipe(output),
      onError: reject,
    })
  })
}

test("both public cart routes handle guest, loading and non-buyer sessions before portal guards", async () => {
  const previousWindow = globalThis.window
  try {
    for (const hash of ["#/cart", "#/buyer/cart", "#/checkout", "#/buyer/checkout"]) {
      globalThis.window = testWindow(hash)
      const controller = new CartController(createMockCartApi({ latencyMs: 0 }))
      const route = () => renderRoute(createElement(NotificationProvider, null, createElement(ChatProvider, null,
        createElement(CartContext.Provider, { value: controller }, createElement(AppRoutes)))))
      globalThis.cartUiAuth = { session: null, loading: false, error: "" }
      assert.match(await route(), /Đăng nhập để xem giỏ hàng/)
      globalThis.cartUiAuth = { session: null, loading: true, error: "" }
      assert.match(await route(), /Đang tải giỏ hàng/)
      globalThis.cartUiAuth = { session: null, loading: false, error: "offline" }
      assert.match(await route(), /Chưa kiểm tra được phiên đăng nhập/)
      globalThis.cartUiAuth = { session: { user: { name: "Seller", roles: ["SELLER"] } }, loading: false, error: "" }
      assert.match(await route(), /Giỏ hàng dành cho người mua/)
    }
  } finally {
    globalThis.window = previousWindow
    delete globalThis.cartUiAuth
  }
})

test("guest, denied and pending states do not render authenticated cart lines", async () => {
  let calls = 0
  const controller = new CartController({ get: async () => { calls++; throw new Error("must not fetch") } })
  assert.match(render(controller, { access: "guest" }), /Đăng nhập để xem giỏ hàng/)
  assert.match(render(controller, { access: "guest" }), /returnTo=%2Fcart/)
  assert.match(render(controller, { access: "forbidden" }), /Giỏ hàng dành cho người mua/)
  assert.match(render(controller, { access: "loading" }), /Đang tải giỏ hàng/)
  assert.equal(calls, 0)
})

test("empty carts block checkout while unavailable lines can be excluded from a selection", async () => {
  const empty = new CartController(createMockCartApi({ empty: true, latencyMs: 0 }))
  await empty.start()
  assert.ok(checkoutDisabled(render(empty)))
  empty.stop()

  const partlyUnavailable = new CartController(createMockCartApi({ unavailable: true, latencyMs: 0 }))
  await partlyUnavailable.start()
  const html = render(partlyUnavailable)
  assert.ok(!checkoutDisabled(html))
  assert.match(html, /Sản phẩm tạm hết hàng/)
  assert.match(html, /aria-label="Chọn tất cả sản phẩm"/)
  partlyUnavailable.stop()
})

test("cart exposes per-item and select-all controls and totals only selected lines", async () => {
  const controller = new CartController(createMockCartApi({ latencyMs: 0 }))
  await controller.start()
  const html = render(controller)
  assert.match(html, /aria-label="Chọn tất cả sản phẩm"/)
  assert.equal((html.match(/aria-label="Chọn sản phẩm /g) ?? []).length, 3)
  assert.match(html, /Sản phẩm đã chọn:<\/dt><dd class="font-semibold text-navy">3<\/dd>/)
  const firstItem = controller.getSnapshot().cart.items[0]
  const selectedSummary = renderToStaticMarkup(createElement(CartContext.Provider, { value: controller }, createElement(CartSummary, { selectedSkuIds: [firstItem.skuId] })))
  const selectedTotal = formatCurrency((BigInt(firstItem.unitPrice) * BigInt(firstItem.quantity)).toString())
  assert.match(selectedSummary, /Sản phẩm đã chọn:<\/dt><dd class="font-semibold text-navy">1<\/dd>/)
  assert.ok(selectedSummary.includes(selectedTotal))
  controller.stop()
})

test("header badge and order summary consume the same snapshot after add and delete", async () => {
  const controller = new CartController(createMockCartApi({ latencyMs: 0 }))
  await controller.start()
  assert.match(render(controller), /aria-label="3 sản phẩm trong giỏ"/)
  assert.match(render(controller), /319\.980\.000/)
  await controller.addItem("SKU-LEICA-M11-BLACK", 1)
  assert.match(render(controller), /aria-label="4 sản phẩm trong giỏ"/)
  assert.match(render(controller), /514\.980\.000/)
  const item = controller.getSnapshot().cart.items[0]
  await controller.removeItem(item.cartItemId)
  const html = render(controller)
  assert.match(html, /aria-label="2 sản phẩm trong giỏ"/)
  assert.match(html, /124\.980\.000/)
  assert.doesNotMatch(html, /<article[^>]*aria-label="Leica/)
  assert.equal(controller.getSnapshot().notice, "Đã xóa sản phẩm khỏi giỏ hàng.")
  controller.stop()
})

test("quantity draft updates line and summary totals immediately while saving", async () => {
  const controller = new CartController(createMockCartApi({ latencyMs: 0 }))
  await controller.start()
  const item = controller.getSnapshot().cart.items[0]
  controller.setQuantity(item.cartItemId, 3)
  const pending = render(controller)
  assert.match(pending, /Đang cập nhật giỏ hàng/)
  assert.match(pending, /709\.980\.000/)
  await delay(600)
  const updated = render(controller)
  assert.match(updated, /709\.980\.000/)
  assert.match(updated, /aria-label="5 sản phẩm trong giỏ"/)
  assert.ok(!checkoutDisabled(updated))
  controller.stop()
})

test("pending delete immediately updates visible cart rows, badge and total", async () => {
  const api = createMockCartApi({ latencyMs: 0 })
  let release
  const controller = new CartController({
    ...api,
    remove: async (itemId, signal) => {
      await new Promise(resolve => { release = resolve })
      return api.remove(itemId, signal)
    },
  })
  await controller.start()
  const item = controller.getSnapshot().cart.items[0]
  const removal = controller.removeItem(item.cartItemId)
  await delay(0)
  const pending = render(controller)
  assert.doesNotMatch(pending, /<article[^>]*aria-label="Leica/)
  assert.match(pending, /aria-label="2 sản phẩm trong giỏ"/)
  assert.match(pending, /124\.980\.000/)
  assert.doesNotMatch(pending, /319\.980\.000/)
  release()
  await removal
  controller.stop()
})

test("clearCart removes all current items and updates the shared cart snapshot", async () => {
  const controller = new CartController(createMockCartApi({ latencyMs: 0 }))
  await controller.start()
  assert.equal(await controller.clearCart(), true)
  assert.equal(controller.getSnapshot().cart.items.length, 0)
  assert.equal(controller.getSnapshot().notice, "")
  assert.match(render(controller), /aria-label="0 sản phẩm trong giỏ"/)
  controller.stop()
})

test("partial checkout cleanup removes only purchased SKU lines", async () => {
  const controller = new CartController(createMockCartApi({ latencyMs: 0 }))
  await controller.start()
  const [purchased, retained] = controller.getSnapshot().cart.items
  assert.ok(purchased)
  assert.ok(retained)
  assert.equal(await controller.removeItemsBySkuIds([purchased.skuId]), true)
  const remainingSkuIds = controller.getSnapshot().cart.items.map(item => item.skuId)
  assert.ok(!remainingSkuIds.includes(purchased.skuId))
  assert.ok(remainingSkuIds.includes(retained.skuId))
  controller.stop()
})

test("checkout orders persist locally and remain available for the Buyer orders list", () => {
  const previousWindow = globalThis.window
  const values = new Map()
  globalThis.window = {
    localStorage: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
  }
  const order = {
    orderId: "local-order-1",
    orderCode: "NX-1",
    status: "PENDING_PAYMENT",
    paymentStatus: "PENDING",
    paymentId: "",
    paymentMethod: "COD",
    shippingMethod: "GHN",
    createdAt: "2026-10-29T00:00:00.000Z",
    subtotal: 100000,
    shippingFee: 30000,
    totalAmount: 130000,
  }
  try {
    saveBuyerOrders([order])
    assert.deepEqual(getBuyerOrders(), [order])
    saveBuyerOrders([{ ...order, orderId: "local-order-2", orderCode: "NX-2" }])
    assert.deepEqual(getBuyerOrders().map(saved => saved.orderId), ["local-order-2", "local-order-1"])
  } finally {
    globalThis.window = previousWindow
  }
})

test("Buyer orders map statuses to Vietnamese labels and filter status groups", () => {
  const orders = ["PENDING_PAYMENT", "PROCESSING", "SHIPPING", "COMPLETED", "CANCELLED"].map((status, index) => ({
    orderId: `order-${index}`,
    status,
  }))
  assert.equal(getOrderStatusPresentation("PENDING_PAYMENT").label, "Chờ lấy hàng")
  assert.equal(getOrderStatusPresentation("PROCESSING").label, "Chờ lấy hàng")
  assert.equal(getOrderStatusPresentation("SHIPPING").label, "Đang vận chuyển")
  assert.equal(getOrderStatusPresentation("COMPLETED").label, "Đã giao hàng")
  assert.equal(getOrderStatusPresentation("CANCELLED").label, "Đã hủy")
  assert.equal(filterBuyerOrders(orders, "ALL").length, 5)
  assert.deepEqual(filterBuyerOrders(orders, "PACKING").map(order => order.status), ["PENDING_PAYMENT", "PROCESSING"])
  assert.deepEqual(filterBuyerOrders(orders, "SHIPPING").map(order => order.status), ["SHIPPING"])
  assert.deepEqual(filterBuyerOrders(orders, "COMPLETED").map(order => order.status), ["COMPLETED"])
  assert.deepEqual(filterBuyerOrders(orders, "CANCELLED").map(order => order.status), ["CANCELLED"])
})

test("Buyer order detail shows progress, item, delivery address and payment summary", () => {
  const html = renderToStaticMarkup(createElement(BuyerOrderDetail, {
    onBack: () => {},
    order: {
      orderId: "order-detail-1",
      orderCode: "NX-20261008-001",
      trackingCode: "GHN-TEST-001",
      status: "PROCESSING",
      paymentStatus: "PENDING",
      paymentId: "",
      paymentMethod: "COD",
      shippingMethod: "GHN",
      createdAt: "2026-10-08T00:00:00.000Z",
      estimatedDeliveryDate: "2026-10-10T20:00:00.000Z",
      subtotal: 195000000,
      shippingFee: 30000,
      totalAmount: 195030000,
      sellerName: "Artisan Studio",
      shippingAddress: {
        addressId: "address-1",
        recipientName: "Nguyễn Văn An",
        phone: "0900000000",
        addressLine: "123 Đường Nguyễn Huệ",
        ward: "Bến Nghé",
        district: "Quận 1",
        province: "TP. Hồ Chí Minh",
        postalCode: "",
        country: "Vietnam",
        isDefault: true,
        createdAt: "2026-10-01T00:00:00.000Z",
      },
      items: [{
        skuId: "SKU-LEICA-M11-BLACK",
        productName: "Leica M11 Rangefinder Digital Camera Black",
        quantity: 1,
        unitPrice: 195000000,
        imageUrl: "https://example.test/leica.jpg",
      }],
    },
  }))
  assert.match(html, /data-ui="buyer-order-detail"/)
  assert.match(html, /Tiến trình thực hiện/)
  assert.doesNotMatch(html, /Ngày dự kiến giao hàng|11\/10\/2026/)
  assert.match(html, /aria-label="Sao chép mã vận đơn GHN-TEST-001"/)
  assert.doesNotMatch(html, /Mã tham chiếu đơn hàng/)
  assert.match(html, /Leica M11 Rangefinder Digital Camera Black/)
  assert.match(html, /Nguyễn Văn An/)
  assert.match(html, /123 Đường Nguyễn Huệ/)
  assert.match(html, /Thông tin thanh toán/)
  assert.match(html, /Chi tiết thanh toán/)
  assert.match(html, /Quay lại đơn hàng/)
  assert.match(html, /<aside\b[^>]*>[\s\S]*Hủy đơn hàng[\s\S]*<\/aside>/)
  assert.doesNotMatch(html, /Thao tác đơn hàng|Cần trợ giúp đơn hàng/)
})

test("cancelled Buyer orders show the cancelled state without pending delivery information", () => {
  const html = renderToStaticMarkup(createElement(BuyerOrderDetail, {
    onBack: () => {},
    order: {
      orderId: "cancelled-order", orderCode: "NX-CANCELLED", status: "CANCELLED",
      paymentMethod: "COD", shippingMethod: "GHN", createdAt: "2026-10-08T00:00:00Z",
      estimatedDeliveryDate: "2026-10-10T20:00:00Z", subtotal: 10000, shippingFee: 0, totalAmount: 10000,
    },
  }))
  assert.match(html, /Đơn hàng đã bị hủy/)
  assert.match(html, /Chưa có mã vận đơn/)
  assert.doesNotMatch(html, /Sao chép mã vận đơn/)
  assert.doesNotMatch(html, /Ngày dự kiến giao hàng|11\/10\/2026|Đang chờ cập nhật tiến trình giao hàng/)
})

test("product detail exposes outline add-to-cart and filled buy-now actions", async () => {
  const controller = new CartController(createMockCartApi({ latencyMs: 0 }))
  await controller.start()
  const html = renderToStaticMarkup(createElement(CartContext.Provider, { value: controller },
    createElement(CartAddButton, { skuId: "SKU-LEICA-M11-BLACK", productId: "product-1", quantity: 1, enabled: true, canBuy: true, permitted: true }),
  ))
  assert.match(html, /Thêm vào giỏ hàng/)
  assert.match(html, /Mua ngay/)
  assert.match(html, /border-brand/)
  assert.match(html, /bg-brand/)
  controller.stop()
})

test("failed mutation displays recovery and locks checkout with last confirmed totals", async () => {
  const api = createMockCartApi({ latencyMs: 0 })
  const controller = new CartController({ ...api, remove: async () => { throw new Error("Mất kết nối, vui lòng tải lại giỏ.") } })
  await controller.start()
  await controller.removeItem(controller.getSnapshot().cart.items[0].cartItemId)
  const html = render(controller)
  assert.match(html, /role="alert"/)
  assert.match(html, /Tải lại giỏ hàng/)
  assert.match(html, /319\.980\.000/)
  assert.ok(checkoutDisabled(html))
  await controller.reload()
  assert.ok(!checkoutDisabled(render(controller)))
  controller.stop()
})


test("authenticated cart and checkout use the shared Buyer header and active cart navigation", async () => {
  const previousWindow = globalThis.window
  const controller = new CartController(createMockCartApi({ latencyMs: 0 }))
  await controller.start()
  try {
    globalThis.cartUiAuth = { session: { user: { name: "Buyer", roles: ["BUYER"] } }, loading: false, error: "" }
    for (const hash of ["#/buyer/cart", "#/cart", "#/buyer/checkout", "#/checkout"]) {
      globalThis.window = testWindow(hash)
      const html = await renderRoute(createElement(NotificationProvider, null, createElement(ChatProvider, null,
        createElement(CartContext.Provider, { value: controller }, createElement(AppRoutes)))))
      assert.match(html, /data-ui="buyer-search"/)
      assert.match(html, /aria-label="Tìm kiếm sản phẩm"/)
      assert.match(html, /Đơn hàng của tôi/)
      assert.match(html, /aria-label="Mở giỏ hàng" aria-current="page"/)
      assert.equal((html.match(/<header /g) ?? []).length, 1)
      assert.equal((html.match(/<main /g) ?? []).length, 1)
      if (hash.includes("checkout")) {
        assert.match(html, /Đang tải thông tin checkout/)
        assert.doesNotMatch(html, /Hiện chỉ hiển thị giao diện Checkout/)
        assert.doesNotMatch(html, /Không tìm thấy trang/)
      } else {
        assert.doesNotMatch(html, /Cập nhật giỏ hàng/)
        assert.match(html, /Số lượng được lưu tự động/)
        assert.match(html, /href="\/buyer"[^>]*>Trang chủ/)
      }
    }
  } finally {
    controller.stop()
    globalThis.window = previousWindow
    delete globalThis.cartUiAuth
  }
})

test("Buyer orders route renders the live order list instead of the demo storefront", async () => {
  const previousWindow = globalThis.window
  try {
    globalThis.cartUiAuth = { session: { user: { name: "Buyer", roles: ["BUYER"] } }, loading: false, error: "" }
    globalThis.window = { location: { hash: "#/buyer/orders" } }
    const html = await renderRoute(createElement(BuyerRoutePage, { route: "/buyer/orders" }))
    assert.match(html, /data-ui="buyer-orders-page"/)
    assert.match(html, /Đang tải đơn hàng/)
    assert.doesNotMatch(html, /Tổng cộng 5 đơn hàng/)
  } finally {
    globalThis.window = previousWindow
    delete globalThis.cartUiAuth
  }
})

test("checkout result is a static success confirmation without order detail rows", async () => {
  const controller = new CartController(createMockCartApi({ latencyMs: 0 }))
  await controller.start()
  try {
    const html = renderToStaticMarkup(createElement(
      CartContext.Provider,
      { value: controller },
      createElement(CheckoutResultPage),
    ))
    assert.match(html, /Thanh toán thành công/)
    assert.match(html, /Thanh toán đã được xác nhận/)
    assert.match(html, /href="#\/buyer\/orders"/)
    assert.match(html, /href="#\/buyer"/)
    assert.doesNotMatch(html, /Đang kiểm tra kết quả thanh toán|PAYMENT_FAILED|orderCode|Tổng cộng/)
  } finally {
    controller.stop()
  }
})

test("Buyer product route renders the catalog product detail page", async () => {
  const previousWindow = globalThis.window
  try {
    globalThis.cartUiAuth = { session: { user: { name: "Buyer", roles: ["BUYER"] } }, loading: false, error: "" }
    globalThis.window = { location: { hash: "#/buyer/product/3" } }
    const html = await renderRoute(createElement(BuyerRoutePage, { route: "/buyer/product/3" }))
    assert.match(html, /data-ui="buyer-product-detail-loading"/)
  } finally {
    globalThis.window = previousWindow
    delete globalThis.cartUiAuth
  }
})
