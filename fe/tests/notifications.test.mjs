import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { createServer } from "vite"

let server, notificationService, invalidateRequestCache
before(async () => {
  server = await createServer({
    configFile: false,
    envDir: false,
    server: { middlewareMode: true },
  })
  ;({ notificationService } = await server.ssrLoadModule(
    "/src/features/notifications/services/notification-service.ts",
  ))
  ;({ invalidateRequestCache } = await server.ssrLoadModule("/src/api/client.ts"))
})
after(async () => {
  await server?.close()
})

test("notification service reads the authenticated user's list and marks one or all read", async () => {
  invalidateRequestCache()
  const previousFetch = globalThis.fetch
  const calls = []
  const notification = {
    notificationId: "9",
    title: "Đơn hàng đã xác nhận",
    content: "Người bán đang chuẩn bị hàng.",
    notificationType: "ORDER",
    relatedEntityType: null,
    relatedEntityId: null,
    readAt: null,
    createdAt: "2026-10-29T08:30:00.000Z",
  }
  globalThis.fetch = async (path, init) => {
    calls.push({ path, init })
    const data = String(path).endsWith("/read-all")
      ? { updatedCount: 1 }
      : String(path).endsWith("/read")
        ? { ...notification, readAt: "2026-10-29T09:00:00.000Z" }
        : [notification]
    return new Response(JSON.stringify({
      statusCode: 200,
      message: "Success",
      data,
      timestamp: new Date().toISOString(),
      traceId: "notifications-test",
    }), { status: 200, headers: { "Content-Type": "application/json" } })
  }
  try {
    const controller = new AbortController()
    assert.deepEqual(await notificationService.list(controller.signal), [notification])
    assert.equal((await notificationService.markRead("9", controller.signal)).readAt, "2026-10-29T09:00:00.000Z")
    assert.equal(await notificationService.markAllRead(controller.signal), 1)
    assert.equal(calls[0].path, "/api/v1/notifications")
    assert.equal(calls[1].path, "/api/v1/notifications/9/read")
    assert.equal(calls[1].init.method, "PATCH")
    assert.equal(calls[2].path, "/api/v1/notifications/read-all")
  } finally {
    globalThis.fetch = previousFetch
  }
})

test("notification service rejects malformed notification data", async () => {
  invalidateRequestCache()
  const previousFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({
    statusCode: 200, message: "Success", data: [{ notificationId: "not-an-id" }],
    timestamp: new Date().toISOString(), traceId: "notifications-test",
  }), { status: 200, headers: { "Content-Type": "application/json" } })
  try {
    await assert.rejects(notificationService.list(new AbortController().signal), error =>
      error.code === "INVALID_NOTIFICATION_RESPONSE",
    )
  } finally {
    globalThis.fetch = previousFetch
  }
})
