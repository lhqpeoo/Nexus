import type { IncomingMessage, Server } from 'node:http';
import type { Socket } from 'node:net';
import type pg from 'pg';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { AppError } from '../../shared/errors.js';
import type { AuthService } from '../user/services/auth.service.js';
import type { AdminRealtimePublisher, AdminRealtimeTopic } from './admin-types.js';

const socketPath = '/api/v1/admin/stream';

const subscribeMessageDto = z
  .object({
    type: z.literal('subscribe'),
    accessToken: z.string().min(1).max(4096),
    topics: z.array(z.enum(['users','reputation','roles','orders','auctions','audit_logs','event_logs','dashboard'])).max(8).optional(),
  })
  .strict();

interface ClientSession {
  userId: string;
  topics: Set<string>;
  token: string;
  verifiedAt: number;
  lastPong: number;
  lastPing: number;
}

export class AdminRealtimeWebSocketServer implements AdminRealtimePublisher {
  private readonly webSocketServer = new WebSocketServer({
    noServer: true,
    maxPayload: 8192,
    perMessageDeflate: false,
  });
  private readonly clients = new Map<WebSocket, ClientSession>();
  private httpServer: Server | undefined;
  private version = 1;
  private dbWatcherTimer: NodeJS.Timeout | undefined;
  private lastSignature = '';
  private checking = false;

  constructor(
    private readonly auth: AuthService,
    private readonly pool: pg.Pool,
    private readonly origin: string,
    private readonly reportError: (error: unknown) => void,
  ) {
    this.webSocketServer.on('connection', (socket) => this.accept(socket));
  }

  attach(server: Server): void {
    if (this.httpServer) return;
    this.httpServer = server;
    server.on('upgrade', this.upgrade);

    this.dbWatcherTimer = setInterval(() => {
      if (this.clients.size === 0 || this.checking) return;
      this.checking=true;
      void this.checkDatabaseChanges().catch((err) => this.reportError(err)).finally(()=>{this.checking=false;});
    }, 3500);
    this.dbWatcherTimer.unref();
  }

  close(): void {
    if (this.dbWatcherTimer) {
      clearInterval(this.dbWatcherTimer);
      this.dbWatcherTimer = undefined;
    }
    if (this.httpServer) {
      this.httpServer.off('upgrade', this.upgrade);
      this.httpServer = undefined;
    }
    for (const socket of this.webSocketServer.clients) {
      socket.terminate();
    }
    this.clients.clear();
  }

  publishUpdate(topics: AdminRealtimeTopic[], summary?: string): void {
    this.version += 1;
    const message = JSON.stringify({
      type: 'admin_data_updated',
      topics,
      summary: summary ?? 'Dữ liệu hệ thống vừa được cập nhật.',
      version: this.version,
      updatedAt: new Date().toISOString(),
    });

    for (const [socket,session] of this.clients.entries()) {
      if (!topics.some(topic=>session.topics.has(topic))) continue;
      void this.sendAuthorized(socket,session,message);
    }
  }

  private async authorize(socket:WebSocket,session:ClientSession):Promise<boolean> {
    if(Date.now()-session.verifiedAt<15000)return true;
    try {
      const {user}=await this.auth.authenticate(session.token);
      if(!user.roles.includes('ADMIN')&&!user.roles.includes('SUPPORT'))throw new Error('Staff role required');
      session.verifiedAt=Date.now();return true;
    } catch {this.clients.delete(socket);socket.close(1008,'Session expired');return false;}
  }
  private async sendAuthorized(socket:WebSocket,session:ClientSession,message:string) {
    if(!await this.authorize(socket,session))return;
    if(socket.readyState!==WebSocket.OPEN)return;
    if(socket.bufferedAmount>262144){socket.close(1013,'Slow consumer');return;}
    socket.send(message);
  }

  private async checkDatabaseChanges(): Promise<void> {
    if (this.clients.size === 0) return;
    await Promise.all([...this.clients].map(([socket,session])=>{
      if(Date.now()-session.lastPong>45000){this.clients.delete(socket);socket.terminate();return false;}
      if(Date.now()-session.lastPing>15000&&socket.readyState===WebSocket.OPEN){session.lastPing=Date.now();socket.ping();}
      return this.authorize(socket,session);
    }));
    if(this.clients.size===0)return;
    const res = await this.pool.query<{ sig: string }>(`
      SELECT concat_ws(':',
        (SELECT COUNT(*) FROM public.users WHERE deleted_at IS NULL),
        (SELECT COALESCE(MAX(updated_at)::text, '') FROM public.users),
        (SELECT COALESCE(MAX(audit_log_id), 0) FROM public.audit_logs),
        (SELECT COALESCE(MAX(event_log_id), 0) FROM public.event_logs),
        (SELECT COUNT(*) FROM public.orders),
        (SELECT COALESCE(MAX(updated_at)::text, '') FROM public.orders),
        (SELECT COUNT(*) FROM public.auctions),
        (SELECT COALESCE(SUM(row_version), 0) FROM public.auctions),
        (SELECT COALESCE(MAX(updated_at)::text, '') FROM public.auctions),
        (SELECT COUNT(*) FROM public.auctions WHERE status='ACTIVE'),
        (SELECT COUNT(*) FROM public.auction_bids),
        (SELECT COALESCE(MAX(updated_at)::text, '') FROM public.payments),
        (SELECT COALESCE(MAX(outbox_id), 0) FROM public.integration_outbox),
        (SELECT COALESCE(MAX(published_at)::text, '') FROM public.integration_outbox),
        (SELECT COUNT(*) FROM public.integration_outbox WHERE status='FAILED'),
        (SELECT COALESCE(MAX(health_check_id), 0) FROM public.system_health_checks)
      ) AS sig
    `);
    const currentSig = res.rows[0]?.sig ?? '';
    if (!this.lastSignature) {
      this.lastSignature = currentSig;
      return;
    }
    if (currentSig !== this.lastSignature) {
      this.lastSignature = currentSig;
      this.publishUpdate(
        ['users', 'reputation', 'roles', 'orders', 'auctions', 'audit_logs', 'event_logs', 'dashboard'],
        'Đồng bộ thời gian thực từ PostgreSQL Database.',
      );
    }
  }

  private readonly upgrade = (request: IncomingMessage, socket: Socket, head: Buffer) => {
    let pathname: string;
    try {
      pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    } catch {
      return;
    }
    if (pathname !== socketPath) {
      return;
    }
    if (request.headers.origin !== this.origin) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }

    this.webSocketServer.handleUpgrade(request, socket, head, (client) => {
      this.webSocketServer.emit('connection', client, request);
    });
  };

  private accept(socket: WebSocket): void {
    socket.on('pong',()=>{const session=this.clients.get(socket);if(session)session.lastPong=Date.now();});
    const authTimeout = setTimeout(() => {
      if (!this.clients.has(socket)) {
        socket.close(1008, 'Authentication required');
      }
    }, 8000);
    authTimeout.unref();

    socket.on('message', (data, isBinary) => {
      if (isBinary) {
        socket.close(1003, 'Text frame required');
        return;
      }
      void this.handleMessage(socket, data.toString('utf8')).catch((error: unknown) => {
        this.reportError(error);
      });
    });

    socket.on('close', () => {
      clearTimeout(authTimeout);
      this.clients.delete(socket);
    });

    socket.on('error', (err) => {
      clearTimeout(authTimeout);
      this.clients.delete(socket);
      this.reportError(err);
    });
  }

  private async handleMessage(socket: WebSocket, raw: string): Promise<void> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }

    const result = subscribeMessageDto.safeParse(parsed);
    if (!result.success) return;

    try {
      const identity = await this.auth.authenticate(result.data.accessToken);
      const user = identity.user;
      const isAdminOrSupport = user.roles.includes('ADMIN') || user.roles.includes('SUPPORT');
      if (!isAdminOrSupport) {
        throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền kết nối kênh Admin Real-time.');
      }
      if(socket.readyState!==WebSocket.OPEN)return;

      this.clients.set(socket, {
        userId: user.id,
        topics: new Set(result.data.topics ?? ['users', 'reputation', 'dashboard']),
        token: result.data.accessToken,
        verifiedAt: Date.now(),
        lastPong: Date.now(),
        lastPing: Date.now(),
      });

      if (socket.readyState === WebSocket.OPEN) {
        socket.send(
          JSON.stringify({
            type: 'admin_stream_connected',
            version: this.version,
            connectedAt: new Date().toISOString(),
          }),
        );
      }
    } catch (error) {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(
          JSON.stringify({
            type: 'error',
            code: error instanceof AppError ? error.code : 'UNAUTHORIZED',
            message: error instanceof AppError ? error.message : 'Xác thực WebSocket thất bại.',
          }),
        );
        socket.close(1008, 'Unauthorized');
      }
    }
  }
}
