import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
let server,parseAiReply,buyerAiService,Panel,aiNavigation,aiCartOptions;
before(async()=>{
  server=await createServer({configFile:false,envDir:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false},esbuild:{jsx:'automatic'}});
  ({parseAiReply,buyerAiService}=await server.ssrLoadModule('/src/features/buyer-ai/services/buyer-ai-service.ts'));
  ({BuyerAiPanel:Panel}=await server.ssrLoadModule('/src/features/buyer-ai/components/BuyerAiPanel.tsx'));
  ({aiNavigation}=await server.ssrLoadModule('/src/features/buyer-ai/services/ai-navigation.ts'));
  ({aiCartOptions}=await server.ssrLoadModule('/src/features/buyer-ai/services/ai-cart.ts'));
});
after(async()=>server?.close());
const id='11111111-1111-4111-8111-111111111111';
const product={productId:id,name:'Đồng hồ',price:'2500000',category:'Đồng hồ',listingType:'FIXED_PRICE',availableQuantity:3,imageUrl:null,href:'https://untrusted.invalid'};
const state={messages:[],draft:'',available:true,checking:false,busy:false,error:'',statusError:'',send(){},retry(){},checkStatus(){},reset(){},stop(){},setDraft(){}};
test('actions use verified targets and fixed Buyer routes, never model supplied URLs or SKUs',()=>{
  const response=parseAiReply({answer:'Kiểm tra rồi xác nhận.',products:[product],auctions:[{auctionId:id,name:'Phiên đồng hồ',code:'AUC-TEST',status:'ACTIVE',currentPrice:'3000000',imageUrl:null,href:'https://untrusted.invalid'}],
    actions:[{type:'ADD_TO_CART',productId:id,quantity:2,skuId:'invented'},{type:'OPEN_PAGE',page:'ORDERS'},{type:'OPEN_AUCTION',auctionId:id}]});
  assert.deepEqual(response.actions[0],{type:'ADD_TO_CART',productId:id,quantity:2});
  assert.equal(aiNavigation(response.actions[1],response.products,response.auctions).href,'/buyer/orders');
  assert.equal(aiNavigation(response.actions[2],response.products,response.auctions).href,`/buyer/auctions/${id}`);
  for(const action of [{type:'OPEN_PAGE',page:'https://untrusted.invalid'},{type:'ADD_TO_CART',productId:'unknown',quantity:1},{type:'ADD_TO_CART',productId:id,quantity:0}]) {
    assert.throws(()=>parseAiReply({answer:'Hi',products:[product],actions:[action]}));
  }
  assert.throws(()=>parseAiReply({answer:'Hi',products:[{...product,listingType:'AUCTION'}],actions:[{type:'ADD_TO_CART',productId:id,quantity:1}]}));
});
test('cart confirmation accepts only fresh active SKUs belonging to the selected fixed-price product',()=>{
  const sku={productId:id,skuId:'sku-one',price:2500000,status:'ACTIVE',availableQuantity:3};
  const detail={productId:id,status:'ACTIVE',listingType:'FIXED_PRICE',skus:[sku,{...sku,skuId:'foreign',productId:'another-product'},{...sku,skuId:'empty',availableQuantity:0},{...sku,skuId:'hidden',status:'INACTIVE'}]};
  assert.deepEqual(aiCartOptions(detail,id),[sku]);
  for(const invalid of [{...detail,status:'INACTIVE'},{...detail,listingType:'AUCTION'},{...detail,productId:'another-product'}]) assert.throws(()=>aiCartOptions(invalid,id));
});
test('product links are rebuilt from IDs, unsupported images are rejected and invalid responses fail clearly',()=>{
  const result=parseAiReply({answer:'Gợi ý sản phẩm',products:[{...product,imageUrl:'javascript:alert(1)'}]});
  assert.equal(result.products[0].href,`/buyer/product/${id}`); assert.equal(result.products[0].imageUrl,null);
  for(const value of [{answer:'',products:[]},{answer:'Hi',products:[{...product,productId:'../admin'}]},{answer:'Hi',products:[{...product,price:'NaN'}]},null]) assert.throws(()=>parseAiReply(value));
});
test('welcome, quota error, typing and unavailable states are understandable and prevent sending at the wrong time',()=>{
  const render=s=>renderToStaticMarkup(createElement(Panel,{state:{...state,...s},active:true,onOpenProduct(){}}));
  assert.match(render({}),/Bạn đang tìm món gì/);
  assert.match(render({available:false}),/Trợ lý AI chưa sẵn sàng/);
  assert.doesNotMatch(render({available:false}),/nhắn người bán/i);
  assert.match(render({busy:true}),/Đang tìm thông tin/); assert.match(render({busy:true}),/>Dừng</);
  assert.match(render({error:'Đã đạt giới hạn'}),/Thử lại/);
});
test('readiness checks are independently cancellable and do not reuse a pending cached request',async()=>{
  const original=globalThis.fetch;const calls=[];
  globalThis.fetch=(url,init)=>new Promise((resolve,reject)=>{
    calls.push({url,init,resolve});
    init.signal.addEventListener('abort',()=>reject(init.signal.reason),{once:true});
  });
  try {
    const controller=new AbortController();
    const stopped=buyerAiService.status(controller.signal);
    const retry=buyerAiService.status();
    assert.equal(calls.length,2);
    assert.equal(calls[0].init.cache,'no-store');
    controller.abort();
    await assert.rejects(stopped,{name:'AbortError'});
    assert.equal(calls[1].init.signal.aborted,false);
    calls[1].resolve(new Response(JSON.stringify({available:true})));
    assert.equal(await retry,true);
  }finally{globalThis.fetch=original;}
});
test('AI text is escaped and product cards show authoritative prices without executing model HTML',()=>{
  const html=renderToStaticMarkup(createElement(Panel,{state:{...state,messages:[{id:'m',role:'assistant',text:'<script>alert(1)</script>',products:[{...product,href:`/buyer/product/${id}`}]}]},active:true,onOpenProduct(){}}));
  assert.ok(!html.includes('<script>')); assert.match(html,/&lt;script&gt;/); assert.match(html,/2.500.000/);
});
test('a completed cart action remains a receipt when the chat panel is reopened',()=>{
  const html=renderToStaticMarkup(createElement(Panel,{state:{...state,cartResults:{[`reply:${id}`]:2},messages:[{id:'reply',role:'assistant',text:'Kiểm tra và xác nhận.',products:[product],actions:[{type:'ADD_TO_CART',productId:id,quantity:2}]}]},active:true,onOpenProduct(){}}));
  assert.match(html,/Đã thêm 2 sản phẩm vào giỏ/);assert.match(html,/Mở giỏ hàng/);
  assert.doesNotMatch(html,/Xác nhận thêm vào giỏ/);assert.doesNotMatch(html,/Đang kiểm tra giá/);
});
test('the frontend calls only the authenticated backend AI API and passes cancellation',async()=>{
  const original=globalThis.fetch; const calls=[];
  globalThis.fetch=async(url,init)=>{calls.push({url,init});return new Response(JSON.stringify({answer:'Xin chào',products:[]}));};
  try {const signal=new AbortController().signal;await buyerAiService.send({message:'Hi',history:[]},signal);
    assert.equal(calls[0].url,'/api/v1/buyer/ai/messages');assert.equal(calls[0].init.signal,signal);
    assert.deepEqual(JSON.parse(calls[0].init.body),{message:'Hi',history:[]});
    assert.ok(!JSON.stringify(calls).includes('generativelanguage.googleapis.com'));
  }finally{globalThis.fetch=original;}
});
