import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { validateAuctionForm, toAuctionLocalDate } from '../src/features/auction/services/seller-auction-validation';
import { SellerAuctionFields } from '../src/features/auction/components/SellerAuctionFields';
import { SellerAuctionForm } from '../src/features/auction/components/SellerAuctionForm';
import { createSellerAuction, getSellerAuctionCreateOptions } from '../src/features/auction/services/auction-service';
import { apiClient } from '../src/api/api-client';
import type { SellerAuctionFormData, SellerAuctionCreateOptions } from '../src/features/auction/types/seller-auction-types';

const mocked=vi.hoisted(()=>({state:{}}));
vi.mock('../src/features/auction/hooks/use-seller-auction-form',()=>({useSellerAuctionForm:()=>mocked.state}));
const product='85922662-dcba-4ea5-a813-72d617037e51',sku='80b5bc97-3f16-48de-9334-7caa7cd02483';
const now=Date.parse('2030-01-01T00:00:00Z');
const options:SellerAuctionCreateOptions={items:[{productId:product,productName:'Máy ảnh thật',skus:[{skuId:sku,skuCode:'CAM-01',label:'Đen',price:'100000',availableQuantity:3}]}],page:1,totalPages:1,serverTime:new Date(now).toISOString(),policy:{minMinutes:60,maxHours:168,minIncrement:10,minReputation:50,maxAuctions:5}};
const form:SellerAuctionFormData={product_id:product,sku_id:sku,starting_price:'100000',bid_increment:'10',reserve_price:'120000',start_at:toAuctionLocalDate(new Date(now+3600000).toISOString()),end_at:toAuctionLocalDate(new Date(now+7200000).toISOString()),status:'SCHEDULED'};
beforeEach(()=>{
  vi.restoreAllMocks();
  mocked.state={form,options,fields:{},error:'',loading:false,pending:false,search:'',page:1,isEdit:false,update:vi.fn(),submit:vi.fn(),setSearch:vi.fn(),setPage:vi.fn(),retry:vi.fn()};
});
describe('Auction Create frontend validation',()=>{
  it('accepts configured boundaries and preserves exact integer money',()=>{
    expect(validateAuctionForm(form,options.policy,now)).toEqual({});
    expect(validateAuctionForm({...form,starting_price:'999999999999',reserve_price:''},options.policy,now)).toEqual({});
    expect(validateAuctionForm({...form,end_at:toAuctionLocalDate(new Date(now+3600000+168*3600000).toISOString())},options.policy,now)).toEqual({});
  });
  it.each(['product_id','sku_id','starting_price','bid_increment','start_at','end_at'])('reports missing %s at the field',key=>{
    expect(validateAuctionForm({...form,[key]:''},options.policy,now)).toHaveProperty(key);
  });
  it('rejects reserve below start, fractional/unsafe money, past/invalid times and unsupported status',()=>{
    for(const value of ['-1','0','1.1','1e5','1000000000000','abc'])expect(validateAuctionForm({...form,starting_price:value},options.policy,now).starting_price).toBeTruthy();
    expect(validateAuctionForm({...form,reserve_price:'99999'},options.policy,now).reserve_price).toBeTruthy();
    expect(validateAuctionForm({...form,bid_increment:'9'},options.policy,now).bid_increment).toBeTruthy();
    expect(validateAuctionForm({...form,start_at:'invalid'},options.policy,now).start_at).toBeTruthy();
    expect(validateAuctionForm({...form,start_at:toAuctionLocalDate(new Date(now).toISOString())},options.policy,now).start_at).toBeTruthy();
    expect(validateAuctionForm({...form,end_at:form.start_at},options.policy,now).end_at).toBeTruthy();
    expect(validateAuctionForm({...form,end_at:toAuctionLocalDate(new Date(now+169*3600000+3600000).toISOString())},options.policy,now).end_at).toBeTruthy();
    const invalidStatus = {...form,status:'ACTIVE'} as unknown as typeof form;
    expect(validateAuctionForm(invalidStatus,options.policy,now).status).toBeTruthy();
    expect(validateAuctionForm(invalidStatus,options.policy,now,true).status).toBeTruthy();
  });
});
describe('Auction Create form and API wiring',()=>{
  it('renders real product/SKU options with stock and only draft/scheduled states for create',()=>{
    const html=renderToStaticMarkup(createElement(SellerAuctionFields,{form,errors:{reserve_price:'Giá bảo lưu chưa hợp lệ.'},options,isEdit:false,disabled:false,onChange:vi.fn()}));
    expect(html).toContain(product);expect(html).toContain(sku);expect(html).toContain('Còn 3');expect(html).toContain('Giá bảo lưu chưa hợp lệ.');
    expect(html).not.toContain('value="ACTIVE"');expect(html).toContain('aria-invalid="true"');
  });
  it('locks pending inputs, shows errors and preserves list navigation',()=>{
    mocked.state={...mocked.state,pending:true};const html=renderToStaticMarkup(createElement(SellerAuctionForm));
    expect(html).toContain('fieldset disabled=""');expect(html).toContain('Đang lưu');expect(html).toContain('href="#/seller/auctions"');
    mocked.state={...mocked.state,pending:false,error:'Uy tín Seller chưa đủ.'};expect(renderToStaticMarkup(createElement(SellerAuctionForm))).toContain('Uy tín Seller chưa đủ.');
  });
  it('allows only draft and scheduled states when editing',()=>{
    const html=renderToStaticMarkup(createElement(SellerAuctionFields,{form,errors:{},options:null,isEdit:true,disabled:false,onChange:vi.fn()}));
    expect(html).not.toContain('id="product_id"');expect(html).not.toContain('value="ACTIVE"');
    expect(html).toContain('value="DRAFT"');expect(html).toContain('value="SCHEDULED"');
  });
  it('loads eligible options with cancellation and posts product/SKU UUIDs to the existing endpoint',async()=>{
    const get=vi.spyOn(apiClient,'get').mockResolvedValue({data:{data:options}});
    const controller=new AbortController();await getSellerAuctionCreateOptions(2,'Máy',controller.signal);
    expect(get).toHaveBeenCalledWith('/seller/auctions/create-options',expect.objectContaining({params:{page:2,pageSize:20,q:'Máy'},signal:controller.signal}));
    const post=vi.spyOn(apiClient,'post').mockResolvedValue({data:{data:{auction_id:product}}});
    await createSellerAuction({...form,start_at:new Date(form.start_at).toISOString(),end_at:new Date(form.end_at).toISOString()});
    expect(post).toHaveBeenCalledWith('/seller/auctions',expect.objectContaining({product_id:product,sku_id:sku,starting_price:'100000'}),expect.any(Object));
    post.mockRejectedValueOnce(new Error('Không tạo được phiên.'));
    await expect(createSellerAuction(form)).rejects.toThrow('Không tạo được phiên.');
  });
});
