import type { IncomingMessage, Server } from 'node:http';
import type { Socket } from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { AppError } from '../../shared/errors.js';
import type { AuthService } from '../user/services/auth.service.js';
import { buyerAuctionIdDto } from './buyer-auction-dto.js';
import type { BuyerAuctionService } from './buyer-auction-service.js';

const socketPath = '/api/v1/buyer/auctions/stream';
const subscribeMessageDto = z.object({
  type: z.literal('subscribe'),
  auctionId: buyerAuctionIdDto,
  accessToken: z.string().min(1).max(4096),
}).strict();
const notificationSubscribeMessageDto = z.object({
  type: z.literal('notifications:subscribe'),
  accessToken: z.string().min(1).max(4096),
}).strict();

export interface BuyerAuctionRealtimePublisher {
  publishAuctionUpdate(auctionId: string): void;
  refreshSubscribedAuctions(): void;
  refreshNotificationSubscribers?(userId?: string): void;
}

interface Subscription {
  auctionId: string;
  userId: string;
}

interface SocketErrorMessage {
  type: 'error';
  statusCode: number;
  code: string;
  message: string;
}

export class BuyerAuctionWebSocketServer implements BuyerAuctionRealtimePublisher {
  private readonly webSocketServer = new WebSocketServer({
    noServer: true,
    maxPayload: 8192,
    perMessageDeflate: false,
  });
  private readonly subscriptions = new Map<WebSocket, Subscription>();
  private readonly notificationSubscriptions = new Map<WebSocket, string>();
  private readonly rooms = new Map<string, Set<WebSocket>>();
  private readonly updateVersions = new Map<string, number>();
  private httpServer: Server | undefined;

  constructor(
    private readonly auth: AuthService,
    private readonly service: BuyerAuctionService,
    private readonly origin: string,
    private readonly reportError: (error: unknown) => void,
  ) {
    this.webSocketServer.on('connection', socket => this.accept(socket));
  }

  attach(server: Server): void {
    if (this.httpServer) throw new Error('Buyer auction WebSocket server is already attached.');
    this.httpServer = server;
    server.on('upgrade', this.upgrade);
  }

  private readonly upgrade = (request: IncomingMessage, socket: Socket, head: Buffer) => {
    let pathname: string;
    try {
      pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    } catch {
      this.rejectUpgrade(socket, 400, 'Bad Request');
      return;
    }

    if (pathname === '/api/v1/admin/stream' || pathname === '/api/v1/chat/stream') {
      return;
    }
    if (pathname !== socketPath) {
      this.rejectUpgrade(socket, 404, 'Not Found');
      return;
    }
    if (request.headers.origin !== this.origin) {
      this.rejectUpgrade(socket, 403, 'Forbidden');
      return;
    }

    this.webSocketServer.handleUpgrade(request, socket, head, client => {
      this.webSocketServer.emit('connection', client, request);
    });
  };

  private rejectUpgrade(socket: Socket, status: number, message: string): void {
    socket.end(`HTTP/1.1 ${status} ${message}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  }

  private accept(socket: WebSocket): void {
    let subscribing = false;
    const authenticationTimeout = setTimeout(() => {
      this.sendError(socket, {
        type: 'error',
        statusCode: 401,
        code: 'AUCTION_AUTH_REQUIRED',
        message: 'Xác thực trước khi tham gia phiên đấu giá.',
      });
      socket.close(1008, 'Authentication required');
    }, 5000);
    authenticationTimeout.unref();

    socket.on('close', () => {
      clearTimeout(authenticationTimeout);
      this.remove(socket);
    });
    socket.on('error', error => this.reportError(error));
    socket.on('message', raw => {
      if (subscribing || this.subscriptions.has(socket) || this.notificationSubscriptions.has(socket)) {
        socket.close(1008, 'One subscription per connection');
        return;
      }
      subscribing = true;
      clearTimeout(authenticationTimeout);
      void this.join(socket, raw.toString()).catch(error => {
        this.rejectSubscription(socket, error);
      });
    });
  }

  private async join(socket: WebSocket, rawMessage: string): Promise<void> {
    let decoded: unknown;
    try {
      decoded = JSON.parse(rawMessage);
    } catch {
      throw new AppError(400, 'INVALID_SUBSCRIPTION', 'Yêu cầu tham gia phiên không hợp lệ.');
    }
    const auctionMessage = subscribeMessageDto.safeParse(decoded);
    const notificationMessage = notificationSubscribeMessageDto.safeParse(decoded);
    if (!auctionMessage.success && !notificationMessage.success) {
      throw new AppError(400, 'INVALID_SUBSCRIPTION', 'Yêu cầu tham gia phiên không hợp lệ.');
    }
    let accessToken: string;
    if (auctionMessage.success) accessToken = auctionMessage.data.accessToken;
    else if (notificationMessage.success) accessToken = notificationMessage.data.accessToken;
    else throw new AppError(400, 'INVALID_SUBSCRIPTION', 'Yêu cầu tham gia phiên không hợp lệ.');
    const { user } = await this.auth.authenticate(accessToken);
    if (notificationMessage.success) {
      if (!user.roles.some(role => role === 'BUYER' || role === 'SELLER' || role === 'SUPPORT')) {
        throw new AppError(403, 'NOTIFICATION_FORBIDDEN', 'Bạn chưa được cấp quyền nhận thông báo.');
      }
      this.notificationSubscriptions.set(socket, user.id);
      this.sendRefresh(socket);
      return;
    }
    if (!auctionMessage.success || !user.roles.includes('BUYER') || !user.permissions.includes('AUCTION.VIEW')) {
      throw new AppError(403, 'AUCTION_FORBIDDEN', 'Bạn chưa được cấp quyền xem phiên đấu giá.');
    }

    if (!auctionMessage.success) return;
    const { auctionId } = auctionMessage.data;
    const detail = await this.service.detail(user.id, auctionId);
    const subscription = { auctionId: detail.auction_id, userId: user.id };
    this.subscriptions.set(socket, subscription);
    const room = this.rooms.get(subscription.auctionId) ?? new Set<WebSocket>();
    room.add(socket);
    this.rooms.set(subscription.auctionId, room);

    const version = this.updateVersions.get(subscription.auctionId) ?? 0;
    const latestDetail = await this.service.detail(user.id, subscription.auctionId);
    if ((this.updateVersions.get(subscription.auctionId) ?? 0) !== version) return;
    this.sendUpdate(socket, latestDetail);
  }

  private rejectSubscription(socket: WebSocket, error: unknown): void {
    if (error instanceof AppError) {
      this.sendError(socket, {
        type: 'error',
        statusCode: error.status,
        code: error.code,
        message: error.message,
      });
      socket.close(error.status === 401 || error.status === 403 ? 1008 : 1000, error.code);
      return;
    }

    this.reportError(error);
    this.sendError(socket, {
      type: 'error',
      statusCode: 503,
      code: 'AUCTION_STREAM_UNAVAILABLE',
      message: 'Không thể tham gia luồng cập nhật đấu giá.',
    });
    socket.close(1011, 'Auction stream unavailable');
  }

  private sendError(socket: WebSocket, message: SocketErrorMessage): void {
    if (socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify(message));
  }

  private sendUpdate(socket: WebSocket, auction: Awaited<ReturnType<BuyerAuctionService['detail']>>): void {
    if (socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ type: 'auction:update', auction }));
  }

  private sendRefresh(socket: WebSocket): void {
    if (socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ type: 'notification:refresh' }));
  }

  private remove(socket: WebSocket): void {
    this.notificationSubscriptions.delete(socket);
    const subscription = this.subscriptions.get(socket);
    if (!subscription) return;
    this.subscriptions.delete(socket);
    const room = this.rooms.get(subscription.auctionId);
    room?.delete(socket);
    if (room?.size === 0) {
      this.rooms.delete(subscription.auctionId);
      this.updateVersions.delete(subscription.auctionId);
    }
  }

  private async publishToRoom(auctionId: string, version: number): Promise<void> {
    const room = this.rooms.get(auctionId);
    if (!room) return;

    await Promise.all([...room].map(async socket => {
      const subscription = this.subscriptions.get(socket);
      if (!subscription || socket.readyState !== WebSocket.OPEN) return;
      try {
        const detail = await this.service.detail(subscription.userId, subscription.auctionId);
        if (this.updateVersions.get(auctionId) !== version) return;
        this.sendUpdate(socket, detail);
      } catch (error) {
        if (this.updateVersions.get(auctionId) !== version) return;
        if (error instanceof AppError && error.status === 404) {
          this.sendError(socket, {
            type: 'error',
            statusCode: 404,
            code: error.code,
            message: error.message,
          });
          socket.close(1008, error.code);
          return;
        }
        this.reportError(error);
        this.sendError(socket, {
          type: 'error',
          statusCode: 503,
          code: 'AUCTION_UPDATE_UNAVAILABLE',
          message: 'Không thể cập nhật phiên đấu giá.',
        });
        socket.close(1011, 'Auction update unavailable');
      }
    }));
  }

  publishAuctionUpdate(auctionId: string): void {
    if (!this.rooms.has(auctionId)) return;
    const version = (this.updateVersions.get(auctionId) ?? 0) + 1;
    this.updateVersions.set(auctionId, version);
    void this.publishToRoom(auctionId, version).catch(error => this.reportError(error));
  }

  refreshSubscribedAuctions(): void {
    for (const auctionId of this.rooms.keys()) this.publishAuctionUpdate(auctionId);
  }

  refreshNotificationSubscribers(userId?: string): void {
    for (const [socket, subscribedUserId] of this.notificationSubscriptions) {
      if (userId === undefined || subscribedUserId === userId) this.sendRefresh(socket);
    }
  }

  close(): void {
    if (this.httpServer) {
      this.httpServer.off('upgrade', this.upgrade);
      this.httpServer = undefined;
    }
    for (const socket of this.webSocketServer.clients) socket.close(1001, 'Server shutting down');
    this.rooms.clear();
    this.subscriptions.clear();
    this.notificationSubscriptions.clear();
    this.updateVersions.clear();
    this.webSocketServer.close();
  }
}
