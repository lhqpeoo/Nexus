import { beforeEach,describe,expect,it,vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SellerAuctionList } from '../src/features/auction/components/SellerAuctionList';
import { SellerAuctionDetail } from '../src/features/auction/components/SellerAuctionDetail';
import { SellerAuctionTable } from '../src/features/auction/components/SellerAuctionTable';
import { SellerAuctionCancelDialog } from '../src/features/auction/components/SellerAuctionCancelDialog';
import { auctionTiming,canConfigureAuction } from '../src/features/auction/utils/auction-formatters';
import type { SellerAuctionDetail as Detail,SellerAuctionItem } from '../src/features/auction/types/seller-auction-types';
const mock=vi.hoisted(()=>({list:{},detail:{}}));
vi.mock('../src/features/auction/hooks/use-seller-auctions',()=>({useAuctionClock:()=>Date.parse('2030-01-01T00:00:00Z'),useSellerAuctions:()=>mock.list,useSellerAuctionDetail:()=>mock.detail}));
const now=Date.parse('2030-01-01T00:00:00Z'),id='067438ab-7904-4527-923d-11da03e20748';
const item:SellerAuctionItem={auction_id:id,auction_code:'AUC-REAL-PUBLIC',product_name:'Máy ảnh thật',starting_price:'100000.00',current_price:'200000.00',start_at:'2030-01-01T01:00:00Z',end_at:'2030-01-01T02:00:00Z',status:'SCHEDULED'};
const detail:Detail={...item,product_id:id,sku_id:id,sku_code:'CAM-01',image_url:null,bid_increment:'10000.00',reserve_price:null,final_price:null,original_end_at:item.end_at,visibility:'PUBLIC',cancellation_reason:null,settled_at:null,extension_count:0,max_extension_count:5,bid_count:1,created_at:'2029-12-31T00:00:00Z',updated_at:'2029-12-31T00:00:00Z',recent_bids:[{bid_id:id,bid_amount:'200000.00',status:'VALID',placed_at:'2030-01-01T00:00:00Z'}],status_history:[{old_status:'DRAFT',new_status:'SCHEDULED',reason:'Seller scheduled auction',created_at:'2029-12-31T00:00:00Z'}]};
beforeEach(()=>{
  mock.list={data:{items:[item],totalItems:21,page:2,pageSize:10,totalPages:3},loading:false,error:'',search:'',status:'ALL',page:2,refresh:vi.fn(),setPage:vi.fn(),setSearch:vi.fn(),setStatus:vi.fn()};
  mock.detail={detail,loading:false,error:'',refresh:vi.fn()};
});
describe('Seller auction management presentation',()=>{
  it('renders real paginated data, search/status controls and create navigation',()=>{
    const html=renderToStaticMarkup(createElement(SellerAuctionList));
    for(const text of ['Quản lý đấu giá','Máy ảnh thật','AUC-REAL-PUBLIC','200.000','Hiển thị 11','21','Tìm mã phiên hoặc tên sản phẩm','href="#/seller/auctions/create"','Phân trang đấu giá'])expect(html).toContain(text);
    expect(html).toContain('<table');expect(html).toContain('lg:hidden');expect(html).not.toContain('248');
  });
  it('distinguishes loading, failed queries and no matching data',()=>{
    mock.list={...mock.list,loading:true};expect(renderToStaticMarkup(createElement(SellerAuctionList))).toContain('Đang tải danh sách đấu giá');
    mock.list={...mock.list,loading:false,error:'Network unavailable'};let html=renderToStaticMarkup(createElement(SellerAuctionList));expect(html).toContain('Network unavailable');expect(html).not.toContain('No Data');
    mock.list={...mock.list,error:'',search:'Missing',data:{items:[],totalItems:0,page:1,pageSize:10,totalPages:0}};
    html=renderToStaticMarkup(createElement(SellerAuctionList));expect(html).toContain('No Data');expect(html).toContain('Không tìm thấy phiên phù hợp');expect(html).not.toContain('Phân trang đấu giá');
  });
  it('hides edit/cancel actions for active, ended and elapsed scheduled auctions',()=>{
    for(const next of [{...item,status:'ACTIVE' as const},{...item,status:'ENDED' as const},{...item,start_at:'2029-12-31T00:00:00Z'}]) {
      const html=renderToStaticMarkup(createElement(SellerAuctionTable,{items:[next],now,onView:vi.fn(),onEdit:vi.fn(),onCancel:vi.fn()}));
      expect(html).not.toContain('>Sửa<');expect(html).not.toContain('>Hủy<');expect(html).toContain('Chi tiết');
    }
    expect(canConfigureAuction(item,now)).toBe(true);expect(canConfigureAuction({...item,status:'DRAFT'},now)).toBe(true);
  });
  it('shows urgency and waiting labels without inventing state transitions',()=>{
    const active={...item,status:'ACTIVE',end_at:'2030-01-01T00:30:00Z'};
    expect(auctionTiming(active,now)).toEqual({label:'Còn 30 phút',urgent:true});
    expect(auctionTiming(active,now+3600000)).toEqual({label:'Đang chờ cập nhật trạng thái',urgent:false});
    expect(auctionTiming(item,now).label).toContain('Bắt đầu sau');
    expect(auctionTiming({...item,status:'DRAFT'},now).label).toBe('Chưa lên lịch');
    expect(auctionTiming({...item,start_at:'invalid'},now).label).toBe('Chưa có thời gian');
  });
  it('shows supplied bids/history and only currently configurable detail actions',()=>{
    let html=renderToStaticMarkup(createElement(SellerAuctionDetail,{auctionId:id}));
    for(const text of ['Máy ảnh thật','Diễn biến phiên đấu giá','Giá hiện tại','Lượt đặt giá gần nhất','200.000','Hợp lệ','Seller scheduled auction','Chỉnh sửa phiên','Hủy phiên đấu giá'])expect(html).toContain(text);
    mock.detail={...mock.detail,detail:{...detail,status:'ACTIVE',recent_bids:[],status_history:[]}};
    html=renderToStaticMarkup(createElement(SellerAuctionDetail,{auctionId:id}));expect(html).toContain('No Data');expect(html).not.toContain('Chỉnh sửa phiên');expect(html).not.toContain('Hủy phiên đấu giá');
  });
  it('provides an explicit reason/confirmation dialog without sending a mutation on render',()=>{
    const html=renderToStaticMarkup(createElement(SellerAuctionCancelDialog,{auction:item,onClose:vi.fn(),onCancelled:vi.fn()}));
    expect(html).toContain('role="alertdialog"');expect(html).toContain('Máy ảnh thật');expect(html).toContain('Lý do hủy');expect(html).toContain('disabled=""');expect(html).toContain('Xác nhận hủy');
  });
});
