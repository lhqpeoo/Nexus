import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server, AdminOrderDetail, AdminOrderTable, adminOrderStatus, adminPaymentLabel, adminOrderHistoryNote, adminOrderStatuses, ReceiptContent, OrderReceiptPage, presentation, useAdminOrders;
before(async () => {
  server = await createServer({configFile:false,envDir:false,optimizeDeps:{noDiscovery:true,include:[]},
    server:{middlewareMode:true,hmr:false,ws:false},esbuild:{jsx:'automatic'}});
  ({ AdminOrderDetail } = await server.ssrLoadModule('/src/features/commerce/components/AdminOrderDetail.tsx'));
  ({ AdminOrderTable } = await server.ssrLoadModule('/src/features/commerce/components/AdminOrderTable.tsx'));
  ({ adminOrderStatus, adminPaymentLabel, adminOrderHistoryNote, adminOrderStatuses } = await server.ssrLoadModule('/src/features/commerce/types/admin-order-types.ts'));
  ({ ReceiptContent, OrderReceiptPage } = await server.ssrLoadModule('/src/features/commerce/components/OrderReceiptPage.tsx'));
  presentation = await server.ssrLoadModule('/src/features/checkout/types/buyer-order-presentation.ts');
  ({ useAdminOrders } = await server.ssrLoadModule('/src/features/commerce/hooks/use-admin-orders.ts'));
});

test('receipt renders immutable item values and does not claim a payment or refund was executed', () => {
  const receipt={receiptId:order.orderId,number:'RC-TEST',issuedAt:order.createdAt,orderedAt:order.createdAt,
    orderCode:order.orderCode,recipient:'Receipt recipient',address:'Saved receipt address',verified:true,
    subtotal:'200000',discount:'0',tax:'0',shipping:'30000',total:'230000',
    items:[{itemId:'item',name:'Saved item name',sku:'SNAPSHOT',quantity:2,price:'100000',total:'200000'}]};
  const html=renderToStaticMarkup(createElement(ReceiptContent,{receipt}));
  for(const value of ['RC-TEST','Saved item name','Saved receipt address','230.000','Biên nhận nội bộ','3/11/2026'])assert.ok(html.includes(value));
  assert.ok(!html.includes('Đã thanh toán'));
});
test('order lists drop refund filters and retain historical status labels', () => {
  assert.equal(presentation.getOrderStatusPresentation('REFUND_PENDING').label,'Đang xử lý hoàn tiền');
  assert.equal(presentation.getOrderStatusPresentation('REFUNDED').label,'Đã hoàn tiền');
  assert.equal(presentation.orderStatusFilters.some(({ value }) => value === 'REFUND'), false);
  assert.equal(adminOrderStatuses.some(([value]) => ['REFUND_PENDING', 'REFUNDED'].includes(value)), false);
});
test('only delivered orders with a receipt confirmation or an existing rating appear in the rating tab', () => {
  const orders = [
    { ...order, orderId: 'awaiting-confirmation', status: 'DELIVERED' },
    { ...order, orderId: 'confirmed', status: 'COMPLETED', buyerConfirmedAt: '2026-11-26T00:00:00Z' },
    { ...order, orderId: 'legacy-rated', status: 'DELIVERED', buyerRatingScore: 4 },
    { ...order, orderId: 'cancelled', status: 'CANCELLED', buyerConfirmedAt: '2026-11-26T00:00:00Z' },
  ];
  assert.deepEqual(presentation.filterBuyerOrders(orders, 'RATING').map(item => item.orderId), ['confirmed', 'legacy-rated']);
  assert.equal(presentation.filterBuyerOrders(orders, 'COMPLETED').length, 3);
});
after(async () => server?.close());
test('staff detail navigation stays within the active Admin or Support order list', () => {
 for (const portal of ['admin', 'support']) {
  const previousWindow=globalThis.window;
  const location={pathname:`/${portal}/orders`,search:'',hash:''};
  const calls=[];
  const update=(method,path)=>{
    calls.push({method,path});
    const url=new URL(path,'http://localhost:8443');
    Object.assign(location,{pathname:url.pathname,search:url.search,hash:url.hash});
  };
  globalThis.window={location,history:{pushState:(_state,_title,path)=>update('push',path),replaceState:(_state,_title,path)=>update('replace',path)},dispatchEvent(){}};
  let state;
  function Harness(){state=useAdminOrders(portal);return null;}
  try {
    renderToStaticMarkup(createElement(Harness));
    assert.equal(state.selectedId,undefined);
    state.open(order.orderId);
    assert.deepEqual(calls[0],{method:'push',path:`/${portal}/orders?id=${order.orderId}`});
    renderToStaticMarkup(createElement(Harness));
    assert.equal(state.selectedId,order.orderId);
    state.back();
    assert.deepEqual(calls[1],{method:'replace',path:`/${portal}/orders`});
    renderToStaticMarkup(createElement(Harness));
    assert.equal(state.selectedId,undefined);
  } finally {
    if(previousWindow===undefined)delete globalThis.window;else globalThis.window=previousWindow;
  }
 }
});
test('receipt back link returns to the role order list rather than the homepage, including while loading', () => {
  for (const ordersPath of ['/admin/orders','/seller/orders','/buyer/orders','/support/orders']) {
    const html=renderToStaticMarkup(createElement(OrderReceiptPage,{receiptId:'test',ordersPath}));
    assert.ok(html.includes(`href="${ordersPath}"`));
    assert.ok(html.includes('Về danh sách đơn hàng'));
    assert.ok(!html.includes('href="/"'));
  }
});
const order = {
  orderId:'166aef8e-2c90-4889-874b-dea4cb5be225',orderCode:'NX-ADMIN-SNAPSHOT',sourceType:'CART',
  buyerName:'Buyer fixture',buyerEmail:'buyer@example.invalid',sellerName:'Seller fixture',
  status:'SHIPPING',paymentStatus:'PENDING',paymentMethod:'COD',createdAt:'2026-11-02T17:10:00Z',
  totalAmount:'230000.00',shippingFee:'30000.00',subtotal:'200000.00',discountAmount:'0',taxAmount:'0',
  version:'a'.repeat(32),recipientName:'Snapshot recipient',recipientPhone:'0900000000',
  address:{addressLine:'Snapshot street'},cancelReason:null,
  shipment:{shipmentId:'shipment',trackingNumber:'TRACKING-1',carrierCode:'GHN',status:'RETURNED',updatedAt:'2026-11-03T01:00:00Z'},
  shipments:[],actions:{canCancel:false},history:[{oldStatus:null,newStatus:'PROCESSING',note:'Order snapshot',createdAt:'2026-11-02T17:10:00Z'}],
  items:[{orderItemId:'item',productName:'Original product snapshot',skuCode:'SKU-ORIGINAL',quantity:2,unitPrice:'100000.00',lineSubtotal:'200000.00'}],
};

test('Admin sees returned and failed shipments without masking a cancelled order', () => {
  assert.equal(adminOrderStatus(order),'RETURNED');
  assert.equal(adminOrderStatus({...order,shipment:{...order.shipment,status:'FAILED'}}),'DELIVERY_FAILED');
  assert.equal(adminOrderStatus({...order,status:'CANCELLED'}),'CANCELLED');
});
test('detail shows snapshots, Vietnam time and server cancellation eligibility', () => {
  const props = {order,onBack:()=>{},onChanged:()=>{}};
  const html = renderToStaticMarkup(createElement(AdminOrderDetail,props));
  for (const value of ['Original product snapshot','Snapshot street','Đã hoàn hàng','3/11/2026','230.000']) assert.ok(html.includes(value));
  assert.ok(!html.includes('Hủy đơn hàng'));
  assert.ok(renderToStaticMarkup(createElement(AdminOrderDetail,{...props,order:{...order,actions:{canCancel:true}}})).includes('Hủy đơn hàng'));
});
test('list renders an explicit empty state and formats amounts', () => {
  assert.match(renderToStaticMarkup(createElement(AdminOrderTable,{orders:[],onOpen:()=>{}})),/Không tìm thấy đơn hàng/);
  const html = renderToStaticMarkup(createElement(AdminOrderTable,{orders:[{...order,displayStatus:'RETURNED'}],onOpen:()=>{}}));
  assert.match(html,/Đã hoàn hàng/);
  assert.match(html,/230.000/);
});

test('order detail shows the API image and a placeholder for older products without images', () => {
  const props = { order, onBack:()=>{}, onChanged:()=>{} };
  const withoutImage = renderToStaticMarkup(createElement(AdminOrderDetail,props));
  assert.match(withoutImage,/Chưa có ảnh/);
  const imageOrder = {...order,items:[{...order.items[0],imageUrl:'https://example.invalid/primary-product.jpg'}]};
  const html = renderToStaticMarkup(createElement(AdminOrderDetail,{...props,order:imageOrder}));
  assert.match(html,/src="https:\/\/example.invalid\/primary-product.jpg"/);
  assert.match(html,/alt="Original product snapshot"/);
});

test('legacy statuses and delivered orders have consistent Vietnamese presentation', () => {
  assert.equal(adminOrderStatus({...order,status:'DELIVERED'}),'COMPLETED');
  assert.equal(adminOrderStatus({...order,status:'REFUND_REQUESTED'}),'REFUND_PENDING');
  const legacy={...order,status:'REFUND_REQUESTED',paymentStatus:'SUCCESS',paymentMethod:'STRIPE_CARD'};
  for(const html of [renderToStaticMarkup(createElement(AdminOrderTable,{orders:[legacy],onOpen(){}})),
    renderToStaticMarkup(createElement(AdminOrderDetail,{order:legacy,onBack(){},onChanged(){}}))]) {
    assert.match(html,/Đang xử lý hoàn tiền/);
    assert.match(html,/Đã thanh toán/);
    assert.ok(!html.includes('REFUND_REQUESTED')&&!html.includes('SUCCESS')&&!html.includes('STRIPE_CARD'));
  }
});

test('COD delivery never implies payment collection, and system notes preserve operator text', () => {
  assert.equal(adminPaymentLabel({...order,status:'DELIVERED'}),'Chưa xác nhận thu tiền COD');
  assert.equal(adminPaymentLabel({...order,status:'PROCESSING'}),'Chờ thu tiền khi giao');
  assert.equal(adminPaymentLabel({...order,status:'DELIVERED',paymentStatus:'SUCCEEDED'}),'Đã thanh toán');
  assert.equal(adminOrderHistoryNote('Buyer created checkout order'),'Người mua đã tạo đơn hàng.');
  assert.equal(adminOrderHistoryNote('Seller note: khách yêu cầu đổi giờ'),'Seller note: khách yêu cầu đổi giờ');
});
