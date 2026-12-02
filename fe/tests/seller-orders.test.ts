import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SellerOrdersPage } from '../src/features/commerce/components/SellerOrdersPage';
import { SellerOrderDetail } from '../src/features/commerce/components/SellerOrderDetail';
import { SellerOrderCancelDialog } from '../src/features/commerce/components/SellerOrderCancelDialog';
import { sellerOrderService } from '../src/features/commerce/services/seller-order-service';
import { apiClient } from '../src/api/api-client';
import type { SellerOrderDetail as Detail } from '../src/features/commerce/types/seller-order-types';
const mock=vi.hoisted(()=>({state:{}}));
vi.mock('../src/features/commerce/hooks/use-seller-orders',()=>({useSellerOrders:()=>mock.state}));
const id='067438ab-7904-4527-923d-11da03e20748',version='a'.repeat(32);
const detail:Detail={orderId:id,orderCode:'NX-SNAPSHOT',sourceType:'CART',status:'PROCESSING',paymentStatus:'PENDING',paymentMethod:'COD',createdAt:'2026-01-01T00:00:00Z',subtotal:'200000.00',discountAmount:'0.00',taxAmount:'0.00',shippingFee:'30000.00',totalAmount:'230000.00',recipientName:'Snapshot recipient',version,shipment:null,recipientPhone:'0900000000',address:{addressLine:'1 Snapshot Street',province:'HCMC'},cancelledAt:null,cancelReason:null,
  items:[{orderItemId:id,productName:'Original snapshot product',skuCode:'ORIGINAL-SKU',quantity:2,unitPrice:'100000.00',lineSubtotal:'200000.00'}],history:[{oldStatus:null,newStatus:'PROCESSING',createdAt:'2026-01-01T00:00:00Z',note:'Checkout created'}],shipments:[],actions:{canCancel:false,canDispatch:false,canViewShipping:false}};
const pageProps={onClearTarget:vi.fn(),onOpenShipping:vi.fn()};
beforeEach(()=>{
  vi.restoreAllMocks();mock.state={filters:{q:'',status:'',paymentStatus:'',from:'',to:''},list:{items:[detail],totalItems:1,page:1,pageSize:10,totalPages:1},loading:false,selectedId:'',detail:null,detailLoading:false,listError:'',detailError:'',actionError:'',success:'',busy:false,command:null,uncertain:false,
    setFilter:vi.fn(),refresh:vi.fn(),setSelectedId:vi.fn(),setPage:vi.fn(),requestCommand:vi.fn(),closeCommand:vi.fn(),confirm:vi.fn()};
});
describe('Seller order frontend uses real API state',()=>{
  it('renders list totals and statuses with no seeded Seller identity',()=>{
    const html=renderToStaticMarkup(createElement(SellerOrdersPage,pageProps));
    expect(html).toContain('NX-SNAPSHOT');expect(html).toContain('230.000');expect(html).toContain('Đang xử lý');expect(html).toContain('Snapshot recipient');expect(html).not.toContain('Luxury Saigon');
  });
  it('renders loading, errors, empty data and mutation result distinctly',()=>{
    mock.state={...mock.state,loading:true};expect(renderToStaticMarkup(createElement(SellerOrdersPage,pageProps))).toContain('Đang tải đơn hàng');
    mock.state={...mock.state,loading:false,list:null};expect(renderToStaticMarkup(createElement(SellerOrdersPage,pageProps))).toContain('No Data');
    mock.state={...mock.state,listError:'API unavailable',success:'Đã hủy thành công'};const html=renderToStaticMarkup(createElement(SellerOrdersPage,pageProps));expect(html).toContain('API unavailable');expect(html).toContain('Đã hủy thành công');expect(html).not.toContain('No Data');
  });
  it('shows snapshots, history and only server-authorized actions',()=>{
    const props={order:detail,busy:false,onBack:vi.fn(),onCommand:vi.fn(),onShipping:vi.fn()};
    const html=renderToStaticMarkup(createElement(SellerOrderDetail,props));
    for(const text of ['Original snapshot product','100.000','1 Snapshot Street','Checkout created'])expect(html).toContain(text);
    expect(html).not.toContain('Hủy đơn hàng');expect(html).not.toContain('Xác nhận xuất hàng');
    const allowed={...detail,actions:{canCancel:true,canDispatch:true,canViewShipping:true}};
    const next=renderToStaticMarkup(createElement(SellerOrderDetail,{...props,order:allowed}));expect(next).toContain('Hủy đơn hàng');expect(next).not.toContain('Xác nhận xuất hàng');expect(next).toContain('Đã lấy hàng');
  });
  it('shows delivered shipment separately from order status and preserves tracking',()=>{
    const shipment={shipmentId:id,trackingNumber:'TRACK-123',carrierCode:'GHN',status:'DELIVERED',updatedAt:'2026-01-02T00:00:00Z'};
    const html=renderToStaticMarkup(createElement(SellerOrderDetail,{order:{...detail,status:'COMPLETED',shipments:[shipment],actions:{canCancel:false,canDispatch:false,canViewShipping:true}},busy:false,onBack:vi.fn(),onCommand:vi.fn(),onShipping:vi.fn()}));
    expect(html).toContain('Hoàn thành');expect(html).toContain('Giao thành công');expect(html).toContain('TRACK-123');expect(html).toContain('Xem vận đơn');
  });
  it('requires confirmation and disables repeated cancellation or unknown-result edits',()=>{
    const html=renderToStaticMarkup(createElement(SellerOrderCancelDialog,{kind:'cancel',orderCode:'NX-SNAPSHOT',busy:true,uncertain:false,error:'',onClose:vi.fn(),onConfirm:vi.fn()}));
    expect(html).toContain('role="alertdialog"');expect(html).toContain('Đang xử lý');expect(html).toContain('textarea disabled');
    const retry=renderToStaticMarkup(createElement(SellerOrderCancelDialog,{kind:'cancel',orderCode:'NX-SNAPSHOT',busy:false,uncertain:true,error:'Network error',onClose:vi.fn(),onConfirm:vi.fn()}));expect(retry).toContain('Network error');expect(retry).toContain('đúng yêu cầu cũ');
  });
  it('calls scoped Seller routes, excludes blank filters and keeps stable dispatch idempotency keys',async()=>{
    const get=vi.spyOn(apiClient,'get').mockResolvedValue({data:{data:detail}}),post=vi.spyOn(apiClient,'post').mockResolvedValue({data:{data:{orderId:id,status:'CANCELLED'}}});
    const signal=new AbortController().signal;
    await sellerOrderService.list({q:'NX',status:'PROCESSING',paymentStatus:'',from:'',to:''},2,signal);
    expect(get).toHaveBeenCalledWith('/seller/orders',{params:{q:'NX',status:'PROCESSING',page:2,pageSize:10},signal});
    await sellerOrderService.detail(id,signal);expect(get).toHaveBeenCalledWith(`/seller/orders/${id}`,{signal});
    await sellerOrderService.cancel(id,version,'Cancel fixture');expect(post).toHaveBeenCalledWith(`/seller/orders/${id}/cancel`,{version,reason:'Cancel fixture'});
    await sellerOrderService.dispatch(id,version,'Dispatch fixture',id);expect(post).toHaveBeenCalledWith(`/seller/orders/${id}/dispatch`,{version,note:'Dispatch fixture'},{headers:{'Idempotency-Key':id}});
  });
});
