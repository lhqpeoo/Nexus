import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdminHomePage } from '../src/pages/admin/AdminHomePage';
import { AdminDashboardCharts } from '../src/features/commerce/components/AdminDashboardCharts';
import { adminDashboardService } from '../src/features/commerce/services/admin-dashboard-service';
import { apiClient } from '../src/api/api-client';
import { subscribeAdminRealtime } from '../src/services/admin.service';
import type { AdminDashboardData } from '../src/features/commerce/types/admin-dashboard-types';
const mock=vi.hoisted(()=>({state:{},token:'test-token',invalidate:vi.fn(),refresh:vi.fn(async()=>({}))}));
vi.mock('../src/features/commerce/hooks/use-admin-dashboard',()=>({useAdminDashboard:()=>mock.state}));
vi.mock('../src/api/client',()=>({getAccessToken:()=>mock.token,invalidateRequestCache:mock.invalidate,request:vi.fn(),refreshSession:mock.refresh}));
const data:AdminDashboardData={generatedAt:'2030-01-01T12:00:00Z',range:{key:'today',from:'2030-01-01T00:00:00Z',to:'2030-01-01T12:00:00Z',previousFrom:'2029-12-31T12:00:00Z',timezone:'UTC'},
  metrics:{gmv:{value:'1000000',previous:'500000',change:100},orders:{value:4,previous:2,change:100},users:{value:1,previous:0,change:null},activeAuctions:0},
  chartSeries:[{date:'2030-01-01',gmv:'1000000',orders:4,bids:0}],orderStatuses:[{status:'COMPLETED',count:1},{status:'PROCESSING',count:3}],topAuctions:[],
  recentEvents:[{eventId:'opaque-event',type:'InvoiceGenerated',title:'Invoice from database',module:'ORDER',actor:'System',occurredAt:null}],database:{latencyMs:12,checkedAt:'2030-01-01T12:00:00Z'},systemHealth:[],outbox:{pending:12,failed:1,oldestPendingAt:null}};
class FakeSocket {
  static OPEN=1;static CONNECTING=0;static CLOSED=3;static instances:FakeSocket[]=[];
  readyState=0;sent:string[]=[];onopen:(()=>void)|null=null;onmessage:((event:{data:string})=>void)|null=null;onclose:((event:{code:number})=>void)|null=null;onerror:(()=>void)|null=null;
  constructor(public url:string){FakeSocket.instances.push(this);}
  send(value:string){this.sent.push(value);}
  open(){this.readyState=1;this.onopen?.();}
  message(value:unknown){this.onmessage?.({data:JSON.stringify(value)});}
  close(code=1000){this.readyState=3;this.onclose?.({code});}
}
const cleanups:(()=>void)[]=[];
beforeEach(()=>{vi.restoreAllMocks();mock.invalidate.mockClear();mock.refresh.mockClear();mock.token='test-token';mock.state={range:'today',data,loading:false,error:'',status:'CONNECTED',refresh:vi.fn(),setRange:vi.fn(),notice:''};});
afterEach(()=>{for(const cleanup of cleanups.splice(0))cleanup();vi.useRealTimers();vi.unstubAllGlobals();});
describe('Admin overview presents server data only',()=>{
  it('renders aggregate reports without optional operational panels',()=>{
    const html=renderToStaticMarkup(createElement(AdminHomePage));
    expect(html).toContain('1.000.000');
    for(const text of ['Invoice from database','ch? x? l?','Gi?m s?t h? th?ng','Phi?n ?ang di?n ra n?i b?t','WebSocket','K? b?o c?o t?nh theo UTC'])expect(html).not.toContain(text);
    expect(html).not.toContain('48,250,900,000');expect(html).not.toContain('Kafka');expect(html).not.toContain('Healthy');
  });
  it('builds chart proportions from real counts rather than fixed percentages',()=>{
    const html=renderToStaticMarkup(createElement(AdminDashboardCharts,{data}));expect(html).toContain('25,0%');expect(html).toContain('75,0%');expect(html).toContain('25 75');expect(html).toContain('2030-01-01');
    const empty={...data,chartSeries:[{date:'2030-01-01',gmv:'0',orders:0,bids:0}],orderStatuses:[]};
    expect(renderToStaticMarkup(createElement(AdminDashboardCharts,{data:empty}))).toContain('No Data');
  });
  it('shows transport and failed-refresh states without replacing good data with fake data',()=>{
    mock.state={...mock.state,error:'Backend unavailable',status:'DISCONNECTED'};
    const html=renderToStaticMarkup(createElement(AdminHomePage));expect(html).toContain('Backend unavailable');expect(html).toContain('lần tải thành công trước đó');expect(html).not.toContain('60 seconds');
    mock.state={...mock.state,data:null,loading:true,error:''};expect(renderToStaticMarkup(createElement(AdminHomePage))).toContain('Đang tải Tổng quan');
  });
  it('calls the authenticated API with selected range/cancellation and rejects malformed data',async()=>{
    const get=vi.spyOn(apiClient,'get').mockResolvedValue({data:{data}}),signal=new AbortController().signal;
    expect(await adminDashboardService.get('7days',signal)).toBe(data);expect(get).toHaveBeenCalledWith('/admin/dashboard',{params:{timeRange:'7days'},signal});
    get.mockResolvedValueOnce({data:{data:null}});await expect(adminDashboardService.get('today')).rejects.toThrow('chưa hợp lệ');
  });
});
describe('Shared Admin WebSocket reconnect and cleanup',()=>{
  function setup() {
    vi.useFakeTimers();FakeSocket.instances=[];
    const target=Object.assign(new EventTarget(),{location:{protocol:'http:',host:'localhost:8443'},setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout});
    vi.stubGlobal('window',target);vi.stubGlobal('WebSocket',FakeSocket);return target;
  }
  it('shares one authenticated socket, coalesces a burst and refreshes after reconnect',async()=>{
    setup();const first=vi.fn(),second=vi.fn(),status=vi.fn();cleanups.push(subscribeAdminRealtime(['dashboard'],first,status),subscribeAdminRealtime(['users'],second));
    expect(FakeSocket.instances).toHaveLength(1);let socket=FakeSocket.instances[0]!;expect(socket.url).not.toContain('test-token');socket.open();expect(JSON.parse(socket.sent[0]!)).toMatchObject({type:'subscribe',accessToken:'test-token'});
    socket.message({type:'admin_stream_connected'});await vi.advanceTimersByTimeAsync(220);first.mockClear();second.mockClear();
    for(let n=0;n<5;n++)socket.message({type:'admin_data_updated',topics:['dashboard'],summary:'Changed'});
    await vi.advanceTimersByTimeAsync(220);expect(first).toHaveBeenCalledOnce();expect(second).not.toHaveBeenCalled();expect(status).toHaveBeenLastCalledWith('CONNECTED');
    socket.close(1006);await vi.advanceTimersByTimeAsync(1000);expect(FakeSocket.instances).toHaveLength(2);
    socket=FakeSocket.instances[1]!;socket.open();socket.message({type:'admin_stream_connected'});await vi.advanceTimersByTimeAsync(220);expect(first).toHaveBeenCalledTimes(2);
  });
  it('cancels queued callbacks/reconnects when the final subscriber unmounts',async()=>{
    setup();const update=vi.fn(),cleanup=subscribeAdminRealtime(['dashboard'],update);const socket=FakeSocket.instances[0]!;socket.open();socket.message({type:'admin_stream_connected'});cleanup();
    await vi.advanceTimersByTimeAsync(60000);expect(update).not.toHaveBeenCalled();expect(FakeSocket.instances).toHaveLength(1);expect(socket.readyState).toBe(FakeSocket.CLOSED);
  });
  it('refreshes credentials after expiration and does not broadcast malformed frames',async()=>{
    setup();const update=vi.fn();cleanups.push(subscribeAdminRealtime(['dashboard'],update));const socket=FakeSocket.instances[0]!;socket.open();socket.onmessage?.({data:'not-json'});expect(update).not.toHaveBeenCalled();
    socket.close(1008);await vi.advanceTimersByTimeAsync(1000);expect(mock.refresh).toHaveBeenCalledOnce();expect(FakeSocket.instances).toHaveLength(2);
  });
});
