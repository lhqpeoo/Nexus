import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { createServer } from 'vite';
let server, dates, shipping, orders;
before(async () => {
  server=await createServer({configFile:false,envDir:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false}});
  dates=await server.ssrLoadModule('/src/utils/date-time.ts');
  shipping=await server.ssrLoadModule('/src/features/fulfillment-notify/types/shipping-presentation.ts');
  orders=await server.ssrLoadModule('/src/features/checkout/types/buyer-order-presentation.ts');
});
after(async()=>server?.close());
test('late UTC events display the next day in Vietnam for both shipments and Buyer orders',()=>{
 const instant='2026-11-02T17:54:36.979Z';
 assert.match(dates.vietnamDateTime(instant),/00:54:36/); assert.match(shipping.dateTime(instant),/3\/11\/2026/);
 assert.equal(orders.formatOrderDate(instant),'3/11/2026'); assert.equal(orders.dateLabel(instant,'fallback'),'3/11/2026');
});
test('timezone-aware input is converted once, and invalid dates show a readable fallback',()=>{
 assert.equal(dates.vietnamDateTime('2026-11-03T00:54:36+07:00'),dates.vietnamDateTime('2026-11-02T17:54:36Z'));
 assert.equal(dates.vietnamDateTime('invalid'),'Chưa xác định'); assert.equal(orders.dateLabel(undefined,'fallback'),'fallback');
});
