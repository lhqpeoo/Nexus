import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
let server, api, auction, checkout, OrderDetail, BuyerOrderCard, Shipping, Cancel, presentation;
before(async () => {
  server = await createServer({ configFile: false, envDir: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false }, esbuild: { jsx: 'automatic' } });
  ({ apiClient: api } = await server.ssrLoadModule('/src/api/api-client.ts'));
  ({ auctionCheckoutService: auction } = await server.ssrLoadModule('/src/features/checkout/services/auction-checkout-service.ts'));
  ({ checkoutService: checkout } = await server.ssrLoadModule('/src/features/checkout/services/checkout-service.ts'));
  ({ SellerOrderDetail: OrderDetail } = await server.ssrLoadModule('/src/features/commerce/components/SellerOrderDetail.tsx'));
  ({ SellerShippingLive: Shipping } = await server.ssrLoadModule('/src/pages/seller/SellerShippingLive.tsx'));
  ({ BuyerOrderCancel: Cancel } = await server.ssrLoadModule('/src/features/checkout/components/BuyerOrderCancel.tsx'));
  ({ BuyerOrderCard } = await server.ssrLoadModule('/src/features/checkout/components/BuyerOrderCard.tsx'));
  presentation = await server.ssrLoadModule('/src/features/checkout/types/buyer-order-presentation.ts');
});
after(async () => { await server?.close(); });
const id = '067438ab-7904-4527-923d-11da03e20748';
test('Buyer order cards show purchased items and open the order without product links', () => {
  const order = {
    orderId: id, orderCode: 'NX-TEST', status: 'PROCESSING', createdAt: '2026-11-07T00:00:00Z',
    subtotal: 150000, totalAmount: 180000,
    items: [
      { orderItemId: 'line-1', productId: id, productName: 'Camera', quantity: 2, unitPrice: 55000, lineSubtotal: 100000, imageUrl: '/camera.jpg' },
      { orderItemId: 'line-2', productId: null, productName: 'Strap', quantity: 1, unitPrice: 50000, lineSubtotal: 50000, imageUrl: null },
    ],
  };
  const html = renderToStaticMarkup(createElement(BuyerOrderCard, { order, onView() {} }));
  assert.match(html, /aria-label="Xem chi tiết đơn NX-TEST"/);
  assert.match(html, /aria-label="Sao chép mã đơn NX-TEST"/);
  assert.match(html, /src="\/camera.jpg"/);
  for (const text of ['Camera', 'Strap', '55.000', '100.000', '180.000']) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /href="\/buyer\/product\/|>Xem chi tiết đơn/);
});
test('auction order carries a stable key and never a client-supplied final price', async () => {
  const calls = [], original = { get: api.get, post: api.post };
  for (const method of ['get','post']) api[method] = async (...args) => { calls.push([method,...args]); return { data: { data: {} } }; };
  try {
    const signal = new AbortController().signal;
    await auction.options(id,signal); await auction.create(id,{ addressId: '2',shippingMethod:'GHTK',paymentMethod:'STRIPE' },'auction-key',signal);
    assert.equal(calls[0][1],`/orders/auction/${id}/options`); assert.equal(calls[1][3].headers['Idempotency-Key'],'auction-key');
    assert.ok(!('finalPrice' in calls[1][2]));
  } finally { Object.assign(api, original); }
});
test('Seller no longer dispatches separately even if an older BE advertises that action', () => {
  const order={orderId:id,orderCode:'NX-TEST',status:'PROCESSING',createdAt:'2026-11-07T00:00:00Z',paymentStatus:'PENDING',paymentMethod:'COD',
    totalAmount:'2000',subtotal:'2000',discountAmount:'0',taxAmount:'0',shippingFee:'0',items:[],history:[],shipments:[],actions:{canCancel:false,canDispatch:true,canViewShipping:true}};
  const html=renderToStaticMarkup(createElement(OrderDetail,{order,onBack(){},onCommand(){},onShipping(){},busy:false}));
  assert.ok(!html.includes('Xác nhận xuất hàng')); assert.ok(html.includes('Đã lấy hàng'));
  const shipping=renderToStaticMarkup(createElement(Shipping,{onClearTarget(){}}));
  assert.match(shipping, /Tồn kho được cập nhật khi vận đơn chuyển sang đang vận chuyển/);
  assert.doesNotMatch(shipping, /Xác nhận xuất kho trước/);
});
test('buyer can directly cancel unpaid/COD orders, while paid, dispatched and review orders do not offer cancellation', async () => {
  for (const status of ['PENDING_PAYMENT','PAYMENT_FAILED','PROCESSING']) assert.ok(renderToStaticMarkup(createElement(Cancel,{order:{orderId:id,status,paymentMethod:'COD'},onCancelled(){}})).includes('Hủy đơn hàng'));
  for (const status of ['PAID','SHIPPING','COMPLETED','PAYMENT_REVIEW','CANCELLED']) assert.equal(renderToStaticMarkup(createElement(Cancel,{order:{orderId:id,status,paymentMethod:'STRIPE'},onCancelled(){}})), '');
  const original = globalThis.fetch, calls = [];
  globalThis.fetch = async (url,init) => { calls.push([url,init]); return new Response(JSON.stringify({data:{status:'CANCELLED'}}),{status:200,headers:{'Content-Type':'application/json'}}); };
  try { await checkout.cancelOrder(id,'Cancel test fixture'); assert.equal(calls[0][0],`/api/v1/orders/${id}/cancel`); assert.deepEqual(JSON.parse(calls[0][1].body),{reason:'Cancel test fixture'}); }
  finally { globalThis.fetch = original; }
});
test('payment review/failure are visible and paid/dispatch progress follows server states', () => {
  assert.equal(presentation.getProgressIndex('PAID'),1); assert.equal(presentation.getProgressIndex('SHIPPING'),2);
  assert.equal(presentation.getOrderStatusPresentation('PAYMENT_REVIEW').label,'Cần đối soát thanh toán');
  assert.equal(presentation.getOrderStatusPresentation('PAYMENT_FAILED').label,'Thanh toán thất bại');
});
