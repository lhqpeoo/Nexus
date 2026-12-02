import "dotenv/config"
import { randomUUID } from "node:crypto"
import type { Pool, PoolClient } from "pg"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { OrderReceiptService } from "../src/modules/commerce/order-receipt-service.js"
import { OrderReceiptRepository } from "../src/modules/commerce/order-receipt-repository.js"
import { CheckoutRepository } from "../src/modules/checkout/checkout-repository.js"
import { createPool } from "../src/db/pool.js"
import { readEnv } from "../src/config/env.js"
import { DrizzleSellerNotificationEventRepository } from "../src/modules/notification/drizzle-seller-notification-event-repository.js"

describe.skipIf(process.env.NEXUS_ADMIN_ORDER_SQL_TEST !== "1")(
  "Order receipt and notification PostgreSQL rollback integration",
  () => {
    let pool: Pool,
      db: PoolClient,
      adapter: Pool,
      seller: string,
      buyer: string,
      admin: string,
      sku: string
    let receipts: OrderReceiptService
    let makeOrder: (status?: string) => Promise<{ id: string; uuid: string }>
    beforeAll(async () => {
      const env = readEnv(process.env)
      if (env.NODE_ENV !== "development") throw new Error("Development only")
      pool = createPool(env)
      db = await pool.connect()
      const guard = await db.query(
        "SELECT config_value FROM system_configs WHERE config_key='SYSTEM_ENV'",
      )
      if (JSON.parse(guard.rows[0]?.config_value ?? "null") !== "DEV")
        throw new Error("DEV database required")
      await db.query("BEGIN")
      await db.query("SET LOCAL TIME ZONE 'UTC'")
      adapter = ({
        query: (sql: string, args?: unknown[]) => db.query(sql, args),
        connect: async () => ({
          query: async (sql: string, args?: unknown[]) => {
            if (sql === "BEGIN") return db.query("SAVEPOINT receipt_test")
            if (sql === "COMMIT") return db.query("RELEASE SAVEPOINT receipt_test")
            if (sql === "ROLLBACK") {
              await db.query("ROLLBACK TO SAVEPOINT receipt_test")
              return db.query("RELEASE SAVEPOINT receipt_test")
            }
            return db.query(sql, args)
          },
          release() {},
        }),
      } as unknown as Pool)
      const ids: string[] = []
      for (let n = 0; n < 3; n++) {
        const tag = `receipt_${randomUUID().slice(0, 10)}_${n}`
        ids.push(
          (
            await db.query(
              "INSERT INTO users(username,email,phone,identity_number,full_name,password_hash,status) VALUES($1,$2,$1,$1,'Receipt fixture','unused','ACTIVE') RETURNING user_id::text AS id",
              [tag, `${tag}@example.invalid`],
            )
          ).rows[0].id,
        )
      }
      ;[seller, buyer, admin] = (ids as [string, string, string])
      const product = await db.query(
        "INSERT INTO products(seller_id,category_id,product_name,slug,status,listing_type,base_price) SELECT $1::bigint,category_id,'Receipt snapshot fixture',$2,'ACTIVE','FIXED_PRICE',1000 FROM categories WHERE deleted_at IS NULL LIMIT 1 RETURNING product_id::text AS id",
        [seller, randomUUID()],
      )
      sku = (
        await db.query(
          "INSERT INTO product_skus(product_id,sku_code,price,status) VALUES($1::bigint,$2,1000,'ACTIVE') RETURNING sku_id::text AS id",
          [product.rows[0].id, randomUUID()],
        )
      ).rows[0].id
      await db.query(
        "INSERT INTO inventory(sku_id,warehouse_id,total_quantity) SELECT $1::bigint,w.warehouse_id,100 FROM warehouses w JOIN system_configs c ON c.config_key='DEFAULT_WAREHOUSE_ID' AND trim(both '\"' from c.config_value)=w.warehouse_code WHERE w.status='ACTIVE'",
        [sku],
      )
      const checkout = new CheckoutRepository(adapter)
      const address = await checkout.createAddress(buyer, {
        recipientName: "QA",
        phone: "0900000000",
        addressLine: "Fixture street",
        ward: "",
        district: "",
        province: "HCMC",
        postalCode: "",
        country: "Vietnam",
        isDefault: false,
      })
      receipts = new OrderReceiptService(new OrderReceiptRepository(adapter))
      makeOrder = async (status = "PAID") => {
        const items = await checkout.getPricedItems([
          { skuId: sku, quantity: 2 },
        ])
        const order = (
          await checkout.createOrders(
            buyer,
            randomUUID(),
            "COD",
            "GHN",
            address,
            items,
          )
        ).orders[0]!
        const row = await db.query(
          "UPDATE orders SET status=$2 WHERE order_id=$1::bigint RETURNING uuid::text",
          [order.orderId, status],
        )
        await db.query(
          "UPDATE payments SET status='SUCCEEDED' WHERE order_id=$1::bigint",
          [order.orderId],
        )
        return { id: order.orderId, uuid: row.rows[0].uuid }
      }
    }, 45000)
    afterAll(async () => {
      if (db) {
        await db.query("ROLLBACK").catch(() => undefined)
        db.release()
      }
      await pool?.end()
    })
    it("writes Seller notification delivery attempts with the real DB timestamp column", async () => {
      const order = await makeOrder()
      const worker = new DrizzleSellerNotificationEventRepository(adapter)
      const eventId = randomUUID()
      await worker.insert(
        db,
        {
          eventId,
          eventType: "OrderCreated",
          aggregateType: "ORDER",
          aggregateId: order.uuid,
          payload: JSON.stringify({ orderId: order.uuid }),
          createdAt: new Date(),
        },
        {
          sellerId: seller,
          entityId: order.id,
          label: "Rollback delivery fixture",
        },
        "PUSH",
        "SENT",
      )
      const attempts = await db.query(
        `SELECT a.attempted_at FROM notification_delivery_attempts a
      JOIN notifications n ON n.notification_id=a.notification_id WHERE n.event_id=$1`,
        [eventId],
      )
      expect(attempts.rows).toHaveLength(1)
      expect(attempts.rows[0].attempted_at).toBeTruthy()
    }, 15000)
    it("issues one authenticated receipt per completed order and detects changed snapshots", async () => {
      const order = await makeOrder("COMPLETED")
      // Isolate candidates so this test never backfills other users even inside its rollback.
      const repo = new OrderReceiptRepository(adapter)
      vi.spyOn(repo, "candidates").mockImplementation(
        async (connection) =>
          (
            await connection.query<{
              id: string
              uuid: string
              buyerId: string
              sellerId: string
            }>(
              'SELECT order_id::text AS id,uuid::text AS uuid,buyer_id::text AS "buyerId",seller_id::text AS "sellerId" FROM orders o WHERE uuid=$1::uuid AND NOT EXISTS(SELECT 1 FROM invoices i WHERE i.order_id=o.order_id) FOR UPDATE',
              [order.uuid],
            )
          ).rows,
      )
      const issuer = new OrderReceiptService(repo)
      expect(await issuer.issueCompleted()).toBe(1)
      expect(await issuer.issueCompleted()).toBe(0)
      const summary = (await receipts.forOrder(order.uuid))!
      const document = await receipts.document(summary.receiptId, {
        id: buyer,
        roles: ["BUYER"],
        permissions: [],
      })
      expect(document.verified).toBe(true)
      expect(document.items[0]?.name).toBe("Receipt snapshot fixture")
      expect(document.orderedAt).toMatch(/Z$/)
      await expect(
        receipts.document(summary.receiptId, {
          id: admin,
          roles: ["BUYER"],
          permissions: [],
        }),
      ).rejects.toMatchObject({ code: "RECEIPT_NOT_FOUND" })
      expect(
        (
          await receipts.document(summary.receiptId, {
            id: admin,
            roles: ["ADMIN"],
            permissions: ["ORDER.VIEW"],
          })
        ).verified,
      ).toBe(true)
      const notifications = await db.query(
        "SELECT content FROM notifications WHERE event_id=$1 AND notification_type='INVOICE'",
        [summary.receiptId],
      )
      expect(notifications.rows).toHaveLength(1)
      expect(notifications.rows[0].content).toContain(
        `/receipts/${summary.receiptId}`,
      )
      await db.query(
        "UPDATE orders SET shipping_fee=shipping_fee+1 WHERE order_id=$1::bigint",
        [order.id],
      )
      await expect(
        receipts.document(summary.receiptId, {
          id: buyer,
          roles: ["BUYER"],
          permissions: [],
        }),
      ).rejects.toMatchObject({ code: "RECEIPT_CHANGED" })
    }, 30000)
  },
)
