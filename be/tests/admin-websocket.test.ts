import { afterEach,describe,expect,it,vi } from 'vitest';
import { createServer,type Server } from 'node:http';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import type { Pool } from 'pg';
import type { AuthService } from '../src/modules/user/services/auth.service.js';
import { AdminRealtimeWebSocketServer } from '../src/modules/admin/admin-websocket.js';
const origin='http://localhost:8443';
let server:Server|undefined,stream:AdminRealtimeWebSocketServer|undefined;
const sockets:WebSocket[]=[];
afterEach(async()=>{vi.restoreAllMocks();for(const socket of sockets.splice(0))socket.terminate();stream?.close();if(server)await new Promise<void>(resolve=>server!.close(()=>resolve()));stream=undefined;server=undefined;vi.useRealTimers();});
async function fixture(role='ADMIN',permissions:string[]=[]) {
  const authenticate=vi.fn(async()=>({user:{id:'1',roles:[role],permissions}}));
  const pool={query:vi.fn(async()=>({rows:[{sig:'baseline'}]}))} as unknown as Pool;
  server=createServer();stream=new AdminRealtimeWebSocketServer({authenticate} as unknown as AuthService,pool,origin,()=>undefined);stream.attach(server);
  server.listen(0,'127.0.0.1');await once(server,'listening');const address=server.address();if(!address||typeof address==='string')throw Error('Port required');
  const connect=async(topics:string[]= ['dashboard'])=>{
    const socket=new WebSocket(`ws://127.0.0.1:${address.port}/api/v1/admin/stream`,{origin});sockets.push(socket);await once(socket,'open');
    const message=once(socket,'message');socket.send(JSON.stringify({type:'subscribe',accessToken:'test-token',topics}));return {socket,message:JSON.parse(String((await message)[0]))};
  };
  return {authenticate,pool,connect,port:address.port};
}
describe('Admin WebSocket authentication and topic isolation',()=>{
  it('acknowledges staff subscriptions and publishes matching events only',async()=>{
    const f=await fixture(),first=await f.connect(['dashboard']),second=await f.connect(['users']);expect(first.message.type).toBe('admin_stream_connected');
    const unexpected=vi.fn();second.socket.on('message',unexpected);const next=once(first.socket,'message');
    stream!.publishUpdate(['dashboard'],'Actual update');const event=JSON.parse(String((await next)[0]));
    expect(event).toMatchObject({type:'admin_data_updated',topics:['dashboard'],summary:'Actual update'});expect(event).not.toHaveProperty('accessToken');
    await new Promise(resolve=>setTimeout(resolve,30));expect(unexpected).not.toHaveBeenCalled();
  });
  it('rejects non-staff even if they hold a USER permission',async()=>{
    const f=await fixture('BUYER',['USER.VIEW']),result=await f.connect();expect(result.message).toMatchObject({type:'error',code:'FORBIDDEN'});
  });
  it('refuses foreign and missing origins before opening a socket',async()=>{
    const f=await fixture();for(const options of [{origin:'https://foreign.invalid'},{}]){
      const socket=new WebSocket(`ws://127.0.0.1:${f.port}/api/v1/admin/stream`,options);sockets.push(socket);
      const status=await new Promise<number>((resolve,reject)=>{socket.on('unexpected-response',(_req,res)=>{res.resume();socket.terminate();resolve(res.statusCode??0);});socket.on('error',()=>undefined);setTimeout(()=>reject(Error('Origin response timeout')),2000).unref();});expect(status).toBe(403);
    }
  });
  it('revalidates a revoked session before delivering another update',async()=>{
    const f=await fixture(),{socket}=await f.connect();f.authenticate.mockRejectedValueOnce(new Error('Session revoked'));
    const clock=vi.spyOn(Date,'now').mockReturnValue(Date.now()+16000),closed=once(socket,'close');stream!.publishUpdate(['dashboard']);
    const [code]=await closed;expect(code).toBe(1008);expect(f.authenticate).toHaveBeenCalledTimes(2);clock.mockRestore();
  });
  it('detects database changes without overlapping watcher queries',async()=>{
    vi.useFakeTimers({toFake:['setInterval','clearInterval']});const f=await fixture(),{socket}=await f.connect();
    await vi.advanceTimersByTimeAsync(3500);vi.mocked(f.pool.query).mockImplementationOnce((async()=>({rows:[{sig:'changed'}]})) as typeof f.pool.query);
    const next=once(socket,'message');await vi.advanceTimersByTimeAsync(3500);expect(JSON.parse(String((await next)[0])).topics).toContain('dashboard');
    const sql=String(vi.mocked(f.pool.query).mock.calls[0]?.[0]);expect(sql).toContain('SUM(row_version)');expect(sql).toContain('system_health_checks');
  });
});
