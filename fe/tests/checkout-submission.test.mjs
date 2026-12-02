import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { createServer } from 'vite';
let server, CheckoutSubmission, checkoutService, parseBuyNowSelection;
before(async () => {
  server=await createServer({configFile:false,envDir:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false}});
  ({CheckoutSubmission}=await server.ssrLoadModule('/src/features/checkout/services/checkout-submission.ts'));
  ({checkoutService}=await server.ssrLoadModule('/src/features/checkout/services/checkout-service.ts'));
  ({parseBuyNowSelection}=await server.ssrLoadModule('/src/features/checkout/hooks/use-checkout-page.ts'));
});
after(async()=>server?.close());
const payload={addressId:'2',items:[{skuId:'4',quantity:1}],paymentMethod:'COD',shippingMethod:'GHN'};
const result={orders:[{orderId:'101',orderCode:'NX-SERVER-CONFIRMED',paymentId:'201',status:'PROCESSING',paymentStatus:'PENDING'}],status:'PENDING_PAYMENT'};
const response=(body,status=200)=>new Response(JSON.stringify({statusCode:status,data:body}),{status,headers:{'Content-Type':'application/json'}});
test('buy-now checkout parses exactly one requested SKU and rejects invalid quantities',()=>{
 assert.deepEqual(parseBuyNowSelection('?buyNowSku=sku-4&buyNowProductId=product-2&buyNowQuantity=3'),{skuId:'sku-4',productId:'product-2',quantity:3});
 assert.deepEqual(parseBuyNowSelection('?buyNowSku=sku-4&buyNowProductId=product-2&buyNowQuantity=0'),{error:'Thông tin sản phẩm mua ngay không hợp lệ. Vui lòng chọn lại sản phẩm.'});
 assert.equal(parseBuyNowSelection('?skus=sku-4,sku-5'),null);
});
test('VietQR initialization sends the complete seller-order group in one request',async()=>{
 const original=globalThis.fetch,calls=[];
 const payment={orderId:'101',orderIds:['101','102'],paymentId:'201',amount:155000,currency:'VND',bankName:'Test Bank',accountNumber:'123',accountName:'Nexus',transferContent:'NEXUS101',qrUrl:'https://example.test/qr',expiresAt:null};
 globalThis.fetch=async(url,init)=>{calls.push({url,init});return response(payment,201);};
 try{
  const result=await checkoutService.createVietQrPayment(['101','102']);
  assert.deepEqual(result,payment);
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,'/api/v1/payments/create-qr');
  assert.equal(calls[0].init.method,'POST');
  assert.deepEqual(JSON.parse(calls[0].init.body),{orderIds:['101','102']});
 }finally{globalThis.fetch=original;}
});
test('checkout posts to BE and returns server identities instead of making local orders',async()=>{
 const original=globalThis.fetch,calls=[];
 globalThis.fetch=async(url,init)=>{calls.push({url,init});return response(result);};
 try {
  const value=await new CheckoutSubmission().submit(payload);
  assert.deepEqual(value,result); assert.equal(calls.length,1); assert.equal(calls[0].url,'/api/v1/orders/checkout');
  assert.equal(calls[0].init.method,'POST'); assert.deepEqual(JSON.parse(calls[0].init.body),payload);
  assert.match(calls[0].init.headers['Idempotency-Key'],/^[0-9a-f-]{36}$/i);
 }finally{globalThis.fetch=original;}
});
test('a server stock rejection cannot become a successful local order and allows a corrected request',async()=>{
 const original=globalThis.fetch,keys=[]; let fail=true;
 globalThis.fetch=async(_url,init)=>{keys.push(init.headers['Idempotency-Key']);return fail?new Response(JSON.stringify({code:'INSUFFICIENT_STOCK',message:'Không đủ tồn kho'}),{status:409,headers:{'Content-Type':'application/json'}}):response(result);};
 try{
  const submission=new CheckoutSubmission();
  await assert.rejects(submission.submit(payload),e=>e.status===409&&e.code==='INSUFFICIENT_STOCK');
  fail=false; await submission.submit({...payload,items:[{skuId:'4',quantity:2}]});
  assert.notEqual(keys[0],keys[1]);
 }finally{globalThis.fetch=original;}
});
test('an uncertain network result reuses the request key and blocks changing its payload before resolution',async()=>{
 const original=globalThis.fetch,keys=[];
 globalThis.fetch=async(_url,init)=>{keys.push(init.headers['Idempotency-Key']);if(keys.length===1)throw new TypeError('Offline');return response(result);};
 try{
  const submission=new CheckoutSubmission(); await assert.rejects(submission.submit(payload));
  await assert.rejects(submission.submit({...payload,shippingMethod:'GHTK'}),/chưa xác định kết quả/);
  assert.equal(keys.length,1); await submission.submit(payload); assert.equal(keys[0],keys[1]);
 }finally{globalThis.fetch=original;}
});
test('double clicks and a repeated successful submission send only one real order request',async()=>{
 const original=globalThis.fetch; let release,requests=0;
 globalThis.fetch=async()=>{requests++;await new Promise(resolve=>{release=resolve;});return response(result);};
 try{
  const submission=new CheckoutSubmission(),first=submission.submit(payload),second=submission.submit(payload);
  assert.equal(first,second); release(); await first; await submission.submit(payload); assert.equal(requests,1);
 }finally{globalThis.fetch=original;}
});
test('an empty order response is not treated as confirmation and retries with the original key',async()=>{
 const original=globalThis.fetch,keys=[];
 globalThis.fetch=async(_url,init)=>{keys.push(init.headers['Idempotency-Key']);return response(keys.length===1?{orders:[],status:'PENDING_PAYMENT'}:result);};
 try{
  const submission=new CheckoutSubmission(); await assert.rejects(submission.submit(payload),/xác nhận tạo đơn hợp lệ/);
  await submission.submit(payload); assert.equal(keys[0],keys[1]);
 }finally{globalThis.fetch=original;}
});
