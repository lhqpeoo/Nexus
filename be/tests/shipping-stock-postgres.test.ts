import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { readEnv } from '../src/config/env.ts';
import { createPool } from '../src/db/pool.ts';
import { CheckoutRepository } from '../src/modules/checkout/checkout-repository.ts';
import { OrderStockRepository } from '../src/modules/checkout/order-stock-repository.ts';
import { OrderStockService } from '../src/modules/checkout/order-stock-service.ts';
import { ShippingRepository } from '../src/modules/shipping/shipping-repository.ts';
import { DrizzleShippingRepository } from '../src/modules/shipping/drizzle-shipping-repository.js';
import { ShippingService } from '../src/modules/shipping/shipping-service.ts';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { StockReservationRepository } from '../src/modules/fulfillment/stock-reservation-repository.js';
import type { CheckoutOrder } from '../src/modules/checkout/checkout-types.js';
describe.skipIf(process.env.NEXUS_SHIPPING_STOCK_SQL_TEST !== '1').each([false,true])('Automatic stock deduction on shipment pickup (rollback, ORM=%s)', (useOrm) => {
 let pool: pg.Pool, db: pg.PoolClient, adapter: pg.Pool, checkout: CheckoutRepository, stock: OrderStockService, shipping: ShippingService;
 let seller: string, buyer: string, sku: string;
 let createOrder: () => Promise<CheckoutOrder>, counts: () => Promise<{total_quantity:number;reserved_quantity:number;available_quantity:number}>;
 beforeAll(async () => {
  const env = readEnv(process.env); if (env.NODE_ENV !== 'development') throw new Error('DEV only');
  pool=createPool(env); db=await pool.connect();
  const guard=await db.query("SELECT config_value FROM system_configs WHERE config_key='SYSTEM_ENV'");
  if (JSON.parse(guard.rows[0]?.config_value ?? 'null') !== 'DEV') throw new Error('DEV database required');
  await db.query('BEGIN'); await db.query("SET LOCAL TIME ZONE 'UTC'");
  adapter = { query: (sql: string, values?: unknown[]) => db.query(sql, values), connect: async () => ({
    query: async (sql: string, values?: unknown[]) => {
      if (sql === 'BEGIN') return db.query('SAVEPOINT shipping_qa');
      if (sql === 'COMMIT') return db.query('RELEASE SAVEPOINT shipping_qa');
      if (sql === 'ROLLBACK') { await db.query('ROLLBACK TO SAVEPOINT shipping_qa'); return db.query('RELEASE SAVEPOINT shipping_qa'); }
      return db.query(sql, values);
    }, release() {},
  }) } as unknown as pg.Pool;
  const user = async () => {
    const tag = randomUUID().replaceAll('-', '').slice(0, 20);
    return (await db.query("INSERT INTO users(username,email,phone,identity_number,full_name,password_hash,status) VALUES($1,$2,$1,$1,'Shipping rollback QA','unused','ACTIVE') RETURNING user_id::text AS id", [tag, `${tag}@example.invalid`])).rows[0]!.id;
  };
  seller = await user(); buyer = await user();
  const product = (await db.query("INSERT INTO products(seller_id,category_id,product_name,slug,status,listing_type,base_price) SELECT $1::bigint,category_id,'Shipping rollback QA',$2,'ACTIVE','FIXED_PRICE',1000 FROM categories WHERE deleted_at IS NULL LIMIT 1 RETURNING product_id::text AS id", [seller, randomUUID()])).rows[0]!.id;
  sku = (await db.query("INSERT INTO product_skus(product_id,sku_code,price,status) VALUES($1::bigint,$2,1000,'ACTIVE') RETURNING sku_id::text AS id", [product, randomUUID()])).rows[0]!.id;
  await db.query("INSERT INTO inventory(sku_id,warehouse_id,total_quantity) SELECT $1::bigint,w.warehouse_id,10 FROM warehouses w JOIN system_configs c ON c.config_key='DEFAULT_WAREHOUSE_ID' AND trim(both '\"' from c.config_value)=w.warehouse_code WHERE w.status='ACTIVE'", [sku]);
  checkout = new CheckoutRepository(adapter); stock = new OrderStockService(new OrderStockRepository(adapter)); shipping = new ShippingService(useOrm ? new DrizzleShippingRepository(adapter) : new ShippingRepository(adapter));
  const address = { addressId: '', recipientName: 'QA', phone: '0900000000', addressLine: 'QA fixture', ward: '', district: '', province: 'HCMC', postalCode: '', country: 'Vietnam' };
  address.addressId = (await checkout.createAddress(buyer, { ...address, isDefault: true })).addressId;
  const line = (await checkout.getPricedItems([{ skuId: sku, quantity: 2 }]))[0];
  createOrder = async () => (await checkout.createOrders(buyer, randomUUID(), 'COD', 'GHN', address, [line])).orders[0]!;
  counts = async () => (await db.query('SELECT total_quantity,reserved_quantity,available_quantity FROM inventory WHERE sku_id=$1::bigint', [sku])).rows[0]!;
 }, 30000);
 beforeEach(async () => { await db.query('SAVEPOINT scenario'); });
 afterEach(async () => { await db.query('ROLLBACK TO SAVEPOINT scenario'); });
 afterAll(async () => { if(db) { await db.query('ROLLBACK').catch(()=>undefined); db.release(); } await pool?.end(); });
 const dispatch = async (order: CheckoutOrder) => {
  const queued=(await stock.queue(seller,1)).items.find(item=>item.orderCode===order.orderCode)!;
  expect(queued).toBeTruthy();
  return stock.dispatch(seller,queued.orderId,{version:queued.version,note:'Rollback fixture actual dispatch'},randomUUID());
 };
 it('creating a label preserves total stock; pickup deducts once and later delivery updates do not deduct again', async () => {
  const order=await createOrder(), key=randomUUID();
  const label=await shipping.createShipment(seller,key,{orderId:order.orderId,carrierCode:'GHN'});
  expect(Math.abs(Date.now()-Date.parse(label.createdAt))).toBeLessThan(60000);
  expect(Math.abs(Date.now()-Date.parse(label.history[0]!.occurredAt))).toBeLessThan(60000);
  expect(await counts()).toEqual({total_quantity:10,reserved_quantity:2,available_quantity:8});
  expect((await shipping.createShipment(seller,key,{orderId:order.orderId,carrierCode:'GHN'})).shipmentId).toBe(label.shipmentId);
  for(const status of ['PICKED_UP','IN_TRANSIT','FAILED','IN_TRANSIT','DELIVERED'] as const) {
   const eventKey=randomUUID(), note=status==='FAILED'?'Rollback fixture delivery failure':undefined;
   await shipping.updateStatus(seller,label.shipmentId,{status,eventKey,note});
   await shipping.updateStatus(seller,label.shipmentId,{status,eventKey,note});
   expect(await counts()).toEqual({total_quantity:8,reserved_quantity:0,available_quantity:8});
  }
  expect(await counts()).toEqual({total_quantity:8,reserved_quantity:0,available_quantity:8});
  expect((await db.query('SELECT status FROM orders WHERE order_id=$1::bigint',[order.orderId])).rows[0].status).toBe('COMPLETED');
  expect((await shipping.getShipment(seller,label.shipmentId))!.history).toHaveLength(6);
  expect((await db.query("SELECT count(*)::int AS count FROM inventory_movements WHERE sku_id=$1::bigint AND movement_type='COMMIT'",[sku])).rows[0].count).toBe(1);
  expect((await db.query("SELECT status FROM inventory_allocations WHERE order_id=$1::bigint",[order.orderId])).rows[0].status).toBe('SHIPPED');
  const delivered=(await shipping.getShipment(seller,label.shipmentId))!;
  expect(Math.abs(Date.now()-Date.parse(delivered.deliveredAt!))).toBeLessThan(60000);
  expect(Math.abs(Date.now()-Date.parse(delivered.history[0]!.occurredAt))).toBeLessThan(60000);
 },45000);
 it('dispatched orders can quote/create labels; cancelling and recreating a label never restores an old order status or stock', async () => {
  const order=await createOrder(); await dispatch(order);
  expect((await shipping.listEligibleOrders(seller)).some(item=>item.orderCode===order.orderCode)).toBe(true);
  expect((await shipping.quote(seller,order.orderId))[0]!.carrierCode).toBe('GHN');
  const label=await shipping.createShipment(seller,randomUUID(),{orderId:order.orderId,carrierCode:'GHN'});
  await shipping.updateStatus(seller,label.shipmentId,{status:'CANCELLED',eventKey:randomUUID()});
  expect((await db.query('SELECT status FROM orders WHERE order_id=$1::bigint',[order.orderId])).rows[0].status).toBe('SHIPPING');
  const replacement=await shipping.createShipment(seller,randomUUID(),{orderId:order.orderId,carrierCode:'GHN'});
  await shipping.updateStatus(seller,replacement.shipmentId,{status:'PICKED_UP',eventKey:randomUUID()});
  expect(await counts()).toEqual({total_quantity:8,reserved_quantity:0,available_quantity:8});
 },30000);
 it('legacy unhanded labels with confirmed holds deduct stock automatically on pickup', async () => {
  const order=await createOrder();
  const label=await shipping.createShipment(seller,randomUUID(),{orderId:order.orderId,carrierCode:'GHN'});
  await db.query("UPDATE orders SET status='DELIVERING' WHERE order_id=$1::bigint",[order.orderId]);
  expect(await counts()).toEqual({total_quantity:10,reserved_quantity:2,available_quantity:8});
  await shipping.updateStatus(seller,label.shipmentId,{status:'PICKED_UP',eventKey:randomUUID()});
  expect(await counts()).toEqual({total_quantity:8,reserved_quantity:0,available_quantity:8});
 },30000);
 it('a cancelled order with a prepared label cannot be handed over or revived by cancelling that label', async () => {
  const order=await createOrder();
  const label=await shipping.createShipment(seller,randomUUID(),{orderId:order.orderId,carrierCode:'GHN'});
  await stock.cancel(buyer,order.orderId,'Rollback buyer cancellation');
  await expect(shipping.updateStatus(seller,label.shipmentId,{status:'PICKED_UP',eventKey:randomUUID()})).rejects.toMatchObject({code:'STOCK_HANDOFF_NOT_READY'});
  await shipping.updateStatus(seller,label.shipmentId,{status:'CANCELLED',eventKey:randomUUID()});
  expect((await db.query('SELECT status FROM orders WHERE order_id=$1::bigint',[order.orderId])).rows[0].status).toBe('CANCELLED');
  expect(await counts()).toEqual({total_quantity:10,reserved_quantity:0,available_quantity:10});
 },30000);
 it('cancelling an unpicked label does not deduct or release holds, and a new label deducts only at pickup', async () => {
  const order=await createOrder();
  const label=await shipping.createShipment(seller,randomUUID(),{orderId:order.orderId,carrierCode:'GHN'});
  await shipping.updateStatus(seller,label.shipmentId,{status:'CANCELLED',eventKey:randomUUID()});
  expect(await counts()).toEqual({total_quantity:10,reserved_quantity:2,available_quantity:8});
  const replacement=await shipping.createShipment(seller,randomUUID(),{orderId:order.orderId,carrierCode:'GHN'});
  await shipping.updateStatus(seller,replacement.shipmentId,{status:'PICKED_UP',eventKey:randomUUID()});
  expect(await counts()).toEqual({total_quantity:8,reserved_quantity:0,available_quantity:8});
 },30000);
 it('missing holds, unpaid orders and refund-pending orders cannot be picked up or partly update stock', async () => {
  const order=await createOrder();
  const label=await shipping.createShipment(seller,randomUUID(),{orderId:order.orderId,carrierCode:'GHN'});
  await db.query("UPDATE orders SET status='REFUND_PENDING' WHERE order_id=$1::bigint",[order.orderId]);
  await expect(shipping.updateStatus(seller,label.shipmentId,{status:'PICKED_UP',eventKey:randomUUID()})).rejects.toMatchObject({code:'STOCK_HANDOFF_NOT_READY'});
  await db.query("UPDATE orders SET status='PROCESSING' WHERE order_id=$1::bigint",[order.orderId]);
  await db.query("UPDATE payments SET payment_method='VNPAY' WHERE order_id=$1::bigint",[order.orderId]);
  await expect(shipping.updateStatus(seller,label.shipmentId,{status:'PICKED_UP',eventKey:randomUUID()})).rejects.toMatchObject({code:'STOCK_HANDOFF_NOT_READY'});
  await db.query("UPDATE payments SET payment_method='COD' WHERE order_id=$1::bigint",[order.orderId]);
  await db.query("UPDATE inventory_reservations SET status='RELEASED' WHERE reference_type='ORDER' AND reference_id=$1::bigint",[order.orderId]);
  await expect(shipping.updateStatus(seller,label.shipmentId,{status:'PICKED_UP',eventKey:randomUUID()})).rejects.toMatchObject({code:'STOCK_HANDOFF_NOT_READY'});
  expect((await shipping.getShipment(seller,label.shipmentId))!.status).toBe('READY_FOR_PICKUP');
  expect((await shipping.getShipment(seller,label.shipmentId))!.history).toHaveLength(1);
  expect(await counts()).toEqual({total_quantity:10,reserved_quantity:2,available_quantity:8});
 },30000);
 it('rolls back inventory and shipment when recording the stock ledger fails after deduction', async () => {
  const order=await createOrder();
  const label=await shipping.createShipment(seller,randomUUID(),{orderId:order.orderId,carrierCode:'GHN'});
  const eventKey=randomUUID();
  const ledger=vi.spyOn(StockReservationRepository.prototype,'record').mockRejectedValueOnce(new Error('Fixture ledger write failed'));
  try {
   await expect(shipping.updateStatus(seller,label.shipmentId,{status:'PICKED_UP',eventKey})).rejects.toThrow('Fixture ledger write failed');
  } finally { ledger.mockRestore(); }
  expect(await counts()).toEqual({total_quantity:10,reserved_quantity:2,available_quantity:8});
  expect((await shipping.getShipment(seller,label.shipmentId))!.status).toBe('READY_FOR_PICKUP');
  expect((await shipping.getShipment(seller,label.shipmentId))!.history).toHaveLength(1);
  expect((await db.query('SELECT status FROM orders WHERE order_id=$1::bigint',[order.orderId])).rows[0].status).toBe('PROCESSING');
  await shipping.updateStatus(seller,label.shipmentId,{status:'PICKED_UP',eventKey});
  expect(await counts()).toEqual({total_quantity:8,reserved_quantity:0,available_quantity:8});
 },30000);
});
