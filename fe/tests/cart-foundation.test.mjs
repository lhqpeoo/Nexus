import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { setTimeout as delay } from "node:timers/promises"
import { createServer } from "vite"

let server,
  CartController,
  createMockCartApi,
  mapCart,
  createCartService,
  clearCartItems,
  client,
  formatCurrency
before(async () => {
  server = await createServer({
    configFile: false,
    envDir: false,
    server: { middlewareMode: true },
    define: {
      "import.meta.env.VITE_USE_MOCK_API": '"false"',
      "import.meta.env.VITE_ENABLE_DEMO": '"false"',
    },
  })
  ;({ CartController } = await server.ssrLoadModule(
    "/src/features/commerce/hooks/cart-controller.ts",
  ))
  ;({ createMockCartApi } = await server.ssrLoadModule("/src/mocks/cart.ts"))
  ;({ mapCart } = await server.ssrLoadModule(
    "/src/features/commerce/services/cart-mapper.ts",
  ))
  ;({ createCartService } = await server.ssrLoadModule(
    "/src/features/commerce/services/cart-service.ts",
  ))
  ;({ clearCartItems } = await server.ssrLoadModule(
    "/src/features/checkout/services/cart-store.ts",
  ))
  client = await server.ssrLoadModule("/src/api/client.ts")
  ;({ formatCurrency } = await server.ssrLoadModule("/src/utils/currency.ts"))
})
after(async () => {
  await server?.close()
})

test('real cart service unwraps backend envelopes and validates before checkout', async () => {
  const previousFetch = globalThis.fetch
  const seed = await createMockCartApi({ latencyMs: 0 }).get()
  const calls = []
  globalThis.fetch = async (path, init) => {
    calls.push({ path, init })
    return new Response(JSON.stringify({ statusCode: 200, message: 'Success', data: seed, timestamp: new Date().toISOString(), traceId: 'cart-test' }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  try {
    const service = createCartService()
    assert.equal((await service.get()).totalAmount, seed.totalAmount)
    assert.equal((await service.validate()).cartId, seed.cartId)
    assert.equal(calls[1].path, '/api/v1/cart/validate')
    assert.equal(calls[1].init.method, 'POST')
    assert.equal(calls[1].init.body, '{}')
  } finally { globalThis.fetch = previousFetch }
})

test('checkout revalidation is serialized, catches newly unavailable items and blocks duplicate requests', async () => {
  const api = createMockCartApi({ latencyMs: 0 })
  let finish, checks = 0
  const controller = new CartController({ ...api, validate: async () => { checks++; return new Promise(resolve => { finish = resolve }) } })
  await controller.start()
  const pending = controller.validateCheckout()
  assert.equal(await controller.validateCheckout(), false)
  await delay(0)
  assert.equal(checks, 1)
  assert.equal(controller.getSnapshot().isMutating, true)
  finish({ ...(await api.get()), checkoutAllowed: false })
  assert.equal(await pending, false)
  assert.match(controller.getSnapshot().notice, /không còn khả dụng/)
  controller.stop()
})

test('mock Add to Cart accepts SKU IDs from the merged catalog', async () => {
  const { mockCatalogProducts } = await server.ssrLoadModule('/src/features/catalog/services/catalog-mock-data.ts')
  const product = mockCatalogProducts.find(product => product.skus.some(sku => sku.status === 'ACTIVE' && sku.availableQuantity > 0))
  const sku = product.skus.find(sku => sku.status === 'ACTIVE' && sku.availableQuantity > 0)
  const api = createMockCartApi({ empty: true, latencyMs: 0 })
  const cart = await api.add(sku.skuId, 1)
  assert.equal(cart.items[0].skuId, sku.skuId)
  assert.equal(cart.items[0].productId, product.productId)
})

async function fixture(apiOverrides = {}) {
  const api = createMockCartApi({ latencyMs: 0 })
  const controller = new CartController({ ...api, ...apiOverrides })
  await controller.start()
  return {
    api,
    controller,
    itemId: controller.getSnapshot().cart.items[0].cartItemId,
  }
}

test("mapper preserves authoritative money/counts, opaque IDs and null adjustments", async () => {
  const seed = await createMockCartApi({ latencyMs: 0 }).get()
  const cart = mapCart({
    ...seed,
    cartId: "9007199254740993",
    subtotal: "9007199254740993123.00",
    totalAmount: "42",
    totalQuantity: 99,
    items: seed.items.map((item) => ({ ...item, lineTotal: "7" })),
  })
  assert.equal(cart.cartId, "9007199254740993")
  assert.equal(cart.subtotal, "9007199254740993123")
  assert.equal(cart.totalAmount, "42")
  assert.equal(cart.totalQuantity, 99)
  assert.equal(cart.items[0].lineTotal, "7")
  assert.equal(cart.discount, null)
  assert.match(formatCurrency(cart.subtotal), /9\.007\.199\.254\.740\.993\.123/)
  for (const invalid of [
    null,
    { ...seed, subtotal: 9007199254740992 },
    { ...seed, tax: "-1" },
    { ...seed, items: [seed.items[0], seed.items[0]] },
  ]) {
    assert.throws(
      () => mapCart(invalid),
      (error) => error.code === "INVALID_CART_RESPONSE",
    )
  }
})

test("real service uses protected cart endpoints and absolute PUT bodies", async () => {
  const previousFetch = globalThis.fetch
  const calls = []
  const seed = await createMockCartApi({ latencyMs: 0 }).get()
  globalThis.fetch = async (path, init) => {
    calls.push({ path, init })
    return new Response(JSON.stringify(seed))
  }
  client.setSession({ accessToken: "cart-test-token" })
  try {
    const api = createCartService()
    await api.get()
    await api.add("sku-1", 2)
    await api.update("item/1", 4)
    await api.remove("item/1")
    assert.deepEqual(
      calls.map((call) => call.path),
      [
        "/api/v1/cart",
        "/api/v1/cart/items",
        "/api/v1/cart/items/item%2F1",
        "/api/v1/cart/items/item%2F1",
      ],
    )
    assert.deepEqual(JSON.parse(calls[1].init.body), {
      skuId: "sku-1",
      quantity: 2,
    })
    assert.deepEqual(JSON.parse(calls[2].init.body), { quantity: 4 })
    assert.equal(calls[2].init.method, "PUT")
    assert.equal(calls[3].init.method, "DELETE")
    calls.forEach((call) =>
      assert.equal(call.init.headers.Authorization, "Bearer cart-test-token"),
    )
    await assert.rejects(
      api.update("item/1", 0),
      (error) => error.code === "INVALID_QUANTITY",
    )
    assert.equal(calls.length, 4)
  } finally {
    globalThis.fetch = previousFetch
    client.setSession(null)
  }
})

test("cart API request is aborted when its bounded request signal expires", async () => {
  const previousFetch = globalThis.fetch
  const previousTimeout = AbortSignal.timeout
  const timeoutController = new AbortController()
  globalThis.fetch = async (_path, init) => new Promise((_resolve, reject) => {
    if (init.signal.aborted) reject(init.signal.reason)
    else init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true })
  })
  AbortSignal.timeout = () => timeoutController.signal
  try {
    const operation = createCartService().add("sku-1", 1)
    await delay(0)
    timeoutController.abort(new DOMException("Request timed out", "TimeoutError"))
    await assert.rejects(operation, error => error.code === "NETWORK_ERROR")
  } finally {
    globalThis.fetch = previousFetch
    AbortSignal.timeout = previousTimeout
  }
})

test("cart scope reset clears any legacy cart localStorage cache", () => {
  const previousWindow = globalThis.window
  const previousLocalStorage = globalThis.localStorage
  const values = new Map([["nexus_buyer_cart", "old-account-cart"]])
  const events = []
  const localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  }
  globalThis.localStorage = localStorage
  globalThis.window = {
    localStorage,
    dispatchEvent: event => events.push(event.type),
  }
  try {
    clearCartItems()
    assert.equal(values.has("nexus_buyer_cart"), false)
    assert.deepEqual(events, ["nexus:cart-changed"])
  } finally {
    globalThis.window = previousWindow
    globalThis.localStorage = previousLocalStorage
  }
})

test("cart controller reset drops account state and allows a clean reload", async () => {
  const firstApi = createMockCartApi({ latencyMs: 0 })
  const controller = new CartController(firstApi)
  await controller.start()
  assert.ok(controller.getSnapshot().cart.items.length > 0)
  controller.reset()
  assert.equal(controller.getSnapshot().cart, null)
  assert.equal(controller.getSnapshot().status, "idle")
  assert.deepEqual(controller.getSnapshot().pendingSkuIds, [])
  assert.equal(await controller.start(), true)
  assert.ok(controller.getSnapshot().cart.items.length > 0)
  controller.stop()
})

test("500ms debounce submits only latest absolute quantity; money stays authoritative meanwhile", async () => {
  const updates = []
  const api = createMockCartApi({ latencyMs: 0 })
  const { controller, itemId } = await fixture({
    update: async (...args) => {
      updates.push(args[1])
      return api.update(...args)
    },
  })
  try {
    const before = controller.getSnapshot().cart.totalAmount
    controller.setQuantity(itemId, 2)
    controller.setQuantity(itemId, 3)
    assert.equal(controller.getSnapshot().cart.totalAmount, before)
    assert.equal(controller.getSnapshot().draftQuantities[itemId], 3)
    assert.equal(controller.getSnapshot().isMutating, true)
    await delay(420)
    assert.deepEqual(updates, [])
    await delay(180)
    assert.deepEqual(updates, [3])
    assert.equal(controller.getSnapshot().cart.items[0].quantity, 3)
    assert.equal(controller.getSnapshot().isMutating, false)
  } finally {
    controller.stop()
  }
})

test("a newer draft waits for in-flight PATCH; no parallel mutations or stale final quantity", async () => {
  const api = createMockCartApi({ latencyMs: 0 })
  const updates = []
  let release
  const gate = new Promise((resolve) => {
    release = resolve
  })
  const { controller, itemId } = await fixture({
    update: async (...args) => {
      updates.push(args[1])
      if (args[1] === 2) await gate
      return api.update(...args)
    },
  })
  try {
    controller.setQuantity(itemId, 2)
    await delay(550)
    controller.setQuantity(itemId, 4)
    await delay(550)
    assert.deepEqual(updates, [2])
    release()
    await delay(80)
    assert.deepEqual(updates, [2, 4])
    assert.equal(controller.getSnapshot().cart.items[0].quantity, 4)
    assert.deepEqual(controller.getSnapshot().draftQuantities, {})
  } finally {
    release()
    controller.stop()
  }
})

test("delete cancels staged quantity and add deduplicates double clicks", async () => {
  let updateCalls = 0,
    addCalls = 0
  const api = createMockCartApi({ latencyMs: 10 })
  const { controller, itemId } = await fixture({
    update: async (...args) => {
      updateCalls++
      return api.update(...args)
    },
    add: async (...args) => {
      addCalls++
      return api.add(...args)
    },
    remove: api.remove,
  })
  try {
    controller.setQuantity(itemId, 2)
    await controller.removeItem(itemId)
    await delay(550)
    assert.equal(updateCalls, 0)
    const first = controller.addItem("SKU-LEICA-M11-BLACK")
    const second = controller.addItem("SKU-LEICA-M11-BLACK")
    assert.equal(first, second)
    await first
    assert.equal(addCalls, 1)
    assert.equal(controller.getSnapshot().cart.itemCount, 3)
    assert.equal(controller.getSnapshot().cart.totalQuantity, 3)
  } finally {
    controller.stop()
  }
})

test("failed mutation retains server totals and reports error until a successful refresh", async () => {
  const { controller, itemId } = await fixture({
    update: async () => {
      throw new client.ApiError(
        409,
        "INSUFFICIENT_STOCK",
        "Chỉ còn 1 sản phẩm.",
      )
    },
  })
  try {
    const original = controller.getSnapshot().cart
    controller.setQuantity(itemId, 2)
    await delay(550)
    assert.equal(controller.getSnapshot().cart, original)
    assert.equal(controller.getSnapshot().errorCode, "INSUFFICIENT_STOCK")
    assert.deepEqual(controller.getSnapshot().draftQuantities, {})
    await controller.reload()
    assert.equal(controller.getSnapshot().error, "")
  } finally {
    controller.stop()
  }
})

test("cleanup drops timers and late responses; controller can restart for StrictMode", async () => {
  let updateCalls = 0,
    resolveAdd
  const api = createMockCartApi({ latencyMs: 0 })
  const response = await api.get()
  const { controller, itemId } = await fixture({
    update: async () => {
      updateCalls++
      return response
    },
    add: () =>
      new Promise((resolve) => {
        resolveAdd = resolve
      }),
  })
  controller.setQuantity(itemId, 2)
  const addition = controller.addItem("SKU-LEICA-M11-BLACK")
  await delay(0)
  controller.stop()
  resolveAdd(response)
  await addition
  await delay(550)
  assert.equal(updateCalls, 0)
  assert.equal(controller.getSnapshot().cart, null)
  await controller.start()
  assert.equal(controller.getSnapshot().status, "ready")
  controller.stop()
})

test("inactive cart makes no guest request; mock covers empty and unavailable carts", async () => {
  let calls = 0
  const controller = new CartController({
    get: async () => {
      calls++
    },
  })
  assert.equal(await controller.addItem("sku"), false)
  assert.equal(await controller.reload(), false)
  assert.equal(calls, 0)
  const empty = await createMockCartApi({ empty: true, latencyMs: 0 }).get()
  assert.equal(empty.itemCount, 0)
  assert.equal(empty.totalAmount, "0")
  assert.equal(empty.checkoutAllowed, false)
  const unavailableApi = createMockCartApi({ unavailable: true, latencyMs: 0 })
  const unavailable = await unavailableApi.get()
  assert.equal(unavailable.checkoutAllowed, false)
  await assert.rejects(
    unavailableApi.update(unavailable.items[0].cartItemId, 2),
    (error) => error.code === "SKU_UNAVAILABLE",
  )
})


test("explicit update flushes drafts immediately, deduplicates clicks and refreshes after PATCH", async () => {
  const api = createMockCartApi({ latencyMs: 0 })
  const calls = []
  const controller = new CartController({ ...api,
    get: async (...args) => { calls.push("GET"); return api.get(...args) },
    update: async (...args) => { calls.push(`PATCH:${args[1]}`); return api.update(...args) },
  })
  await controller.start()
  calls.length = 0
  try {
    const id = controller.getSnapshot().cart.items[0].cartItemId
    controller.setQuantity(id, 2)
    controller.setQuantity(id, 3)
    const first = controller.updateCart()
    assert.equal(first, controller.updateCart())
    assert.equal(controller.getSnapshot().isUpdating, true)
    assert.equal(await controller.validateCheckout(), false)
    assert.equal(await first, true)
    assert.deepEqual(calls, ["PATCH:3", "GET"])
    assert.equal(controller.getSnapshot().cart.items[0].quantity, 3)
    assert.deepEqual(controller.getSnapshot().draftQuantities, {})
    assert.equal(controller.getSnapshot().isUpdating, false)
    assert.equal(controller.getSnapshot().notice, "")
    await delay(550)
    assert.deepEqual(calls, ["PATCH:3", "GET"])
  } finally { controller.stop() }
})

test("successful checkout validation does not publish an automatic success notice", async () => {
  const { controller } = await fixture()
  try {
    assert.equal(await controller.validateCheckout(), true)
    assert.equal(controller.getSnapshot().notice, "")
  } finally {
    controller.stop()
  }
})

test("explicit update waits for an in-flight write and preserves the latest draft", async () => {
  const api = createMockCartApi({ latencyMs: 0 })
  const calls = []
  let release
  const gate = new Promise(resolve => { release = resolve })
  const controller = new CartController({ ...api,
    get: async (...args) => { calls.push("GET"); return api.get(...args) },
    update: async (...args) => { calls.push(`PATCH:${args[1]}`); if (args[1] === 2) await gate; return api.update(...args) },
  })
  await controller.start()
  calls.length = 0
  try {
    const id = controller.getSnapshot().cart.items[0].cartItemId
    controller.setQuantity(id, 2)
    await delay(550)
    controller.setQuantity(id, 3)
    await delay(550) // Older queued PATCH becomes obsolete before it starts.
    controller.setQuantity(id, 4)
    const pending = controller.updateCart()
    controller.setQuantity(id, 5) // Controls lock during explicit synchronization.
    assert.deepEqual(calls, ["PATCH:2"])
    release()
    assert.equal(await pending, true)
    assert.deepEqual(calls, ["PATCH:2", "PATCH:4", "GET"])
    assert.equal(controller.getSnapshot().cart.items[0].quantity, 4)
  } finally { release(); controller.stop() }
})

test("explicit update preserves a failed PATCH error, blocks checkout and allows recovery", async () => {
  const api = createMockCartApi({ latencyMs: 0 })
  let gets = 0
  const controller = new CartController({ ...api,
    get: async (...args) => { gets++; return api.get(...args) },
    update: async () => { throw new Error("Stock changed") },
  })
  await controller.start()
  try {
    const original = controller.getSnapshot().cart
    controller.setQuantity(original.items[0].cartItemId, 2)
    assert.equal(await controller.updateCart(), false)
    assert.equal(gets, 1)
    assert.equal(controller.getSnapshot().cart, original)
    assert.match(controller.getSnapshot().error, /Stock changed/)
    assert.equal(await controller.validateCheckout(), false)
    assert.equal(await controller.updateCart(), true)
    assert.equal(gets, 2)
    assert.equal(controller.getSnapshot().error, "")
  } finally { controller.stop() }
})
