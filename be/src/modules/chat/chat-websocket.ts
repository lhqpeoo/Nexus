import type { IncomingMessage, Server } from 'node:http';
import type { Socket } from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import type { AuthService } from '../user/services/auth.service.js';
import type {
  ChatConversationSummary,
  ChatMessageDto,
  ChatRealtimePublisher,
  UnreadCountSummary,
} from './chat-types.js';

const CHAT_SOCKET_PATH = '/api/v1/chat/stream';

const incomingClientEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('subscribe'),
    accessToken: z.string().min(1).max(4096),
  }),
  z.object({
    type: z.literal('typing'),
    conversationId: z.string().uuid(),
    peerUserId: z.string().min(1).max(40),
    isTyping: z.boolean(),
  }),
  z.object({
    type: z.literal('ping'),
  }),
]);

interface ClientSession {
  userId: string;
  userName: string;
  token: string;
  verifiedAt: number;
  lastPong: number;
  lastPing: number;
}

export class ChatRealtimeWebSocketServer implements ChatRealtimePublisher {
  private readonly webSocketServer = new WebSocketServer({
    noServer: true,
    maxPayload: 16384,
    perMessageDeflate: false,
  });
  private readonly clients = new Map<WebSocket, ClientSession>();
  private readonly userSockets = new Map<string, Set<WebSocket>>();
  private httpServer: Server | undefined;
  private heartbeatTimer: NodeJS.Timeout | undefined;

  constructor(
    private readonly auth: AuthService,
    private readonly origin: string,
    private readonly reportError: (error: unknown) => void,
  ) {
    this.webSocketServer.on('connection', (socket) => this.accept(socket));
  }

  attach(server: Server): void {
    if (this.httpServer) return;
    this.httpServer = server;
    server.on('upgrade', this.upgrade);

    this.heartbeatTimer = setInterval(() => {
      if (this.clients.size === 0) return;
      void this.tickHeartbeat().catch((err) => this.reportError(err));
    }, 15_000);
    this.heartbeatTimer.unref();
  }

  close(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = undefined;
    }
    if (this.httpServer) {
      this.httpServer.off('upgrade', this.upgrade);
      this.httpServer = undefined;
    }
    for (const socket of this.webSocketServer.clients) {
      socket.terminate();
    }
    this.clients.clear();
    this.userSockets.clear();
  }

  isUserOnline(userId: string): boolean {
    const set = this.userSockets.get(String(userId));
    return Boolean(set && set.size > 0);
  }

  publishMessageCreated(params: {
    conversation: ChatConversationSummary;
    buyerConversation: ChatConversationSummary;
    sellerConversation: ChatConversationSummary;
    message: ChatMessageDto;
    buyerUnread: UnreadCountSummary;
    sellerUnread: UnreadCountSummary;
  }): void {
    const buyerId = String(params.buyerConversation.buyerId);
    const sellerId = String(params.sellerConversation.sellerId);

    this.sendToUser(buyerId, {
      type: 'chat.message.created',
      conversation: {
        ...params.buyerConversation,
        peer: {
          ...params.buyerConversation.peer,
          isOnline: this.isUserOnline(sellerId),
        },
      },
      message: params.message,
      unread: params.buyerUnread,
    });

    this.sendToUser(sellerId, {
      type: 'chat.message.created',
      conversation: {
        ...params.sellerConversation,
        peer: {
          ...params.sellerConversation.peer,
          isOnline: this.isUserOnline(buyerId),
        },
      },
      message: params.message,
      unread: params.sellerUnread,
    });
  }

  publishConversationRead(params: {
    conversationUuid: string;
    readerUserId: string;
    peerUserId: string;
    readAt: string;
    readerUnread: UnreadCountSummary;
  }): void {
    this.sendToUser(String(params.readerUserId), {
      type: 'chat.conversation.read',
      conversationId: params.conversationUuid,
      readerUserId: String(params.readerUserId),
      readAt: params.readAt,
      unread: params.readerUnread,
    });

    this.sendToUser(String(params.peerUserId), {
      type: 'chat.conversation.read',
      conversationId: params.conversationUuid,
      readerUserId: String(params.readerUserId),
      readAt: params.readAt,
    });
  }

  private sendToUser(userId: string, payload: Record<string, unknown>) {
    const sockets = this.userSockets.get(String(userId));
    if (!sockets || sockets.size === 0) return;
    const serialized = JSON.stringify(payload);
    for (const socket of sockets) {
      const session = this.clients.get(socket);
      if (!session) continue;
      void this.sendAuthorized(socket, session, serialized);
    }
  }

  private broadcastPresence(userId: string, isOnline: boolean) {
    const serialized = JSON.stringify({
      type: 'chat.presence',
      userId: String(userId),
      isOnline,
      timestamp: new Date().toISOString(),
    });
    for (const [socket, session] of this.clients.entries()) {
      if (session.userId === String(userId)) continue;
      void this.sendAuthorized(socket, session, serialized);
    }
  }

  private async authorize(socket: WebSocket, session: ClientSession): Promise<boolean> {
    if (Date.now() - session.verifiedAt < 20_000) return true;
    try {
      await this.auth.authenticate(session.token);
      session.verifiedAt = Date.now();
      return true;
    } catch {
      this.removeSocket(socket);
      socket.close(1008, 'Session expired');
      return false;
    }
  }

  private async sendAuthorized(socket: WebSocket, session: ClientSession, message: string) {
    if (!(await this.authorize(socket, session))) return;
    if (socket.readyState !== WebSocket.OPEN) return;
    if (socket.bufferedAmount > 262_144) {
      socket.close(1013, 'Slow consumer');
      return;
    }
    socket.send(message);
  }

  private async tickHeartbeat(): Promise<void> {
    await Promise.all(
      [...this.clients.entries()].map(async ([socket, session]) => {
        if (Date.now() - session.lastPong > 50_000) {
          this.removeSocket(socket);
          socket.terminate();
          return;
        }
        if (Date.now() - session.lastPing > 15_000 && socket.readyState === WebSocket.OPEN) {
          session.lastPing = Date.now();
          socket.ping();
        }
        await this.authorize(socket, session);
      }),
    );
  }

  private readonly upgrade = (request: IncomingMessage, socket: Socket, head: Buffer) => {
    let pathname: string;
    try {
      pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    } catch {
      return;
    }
    if (pathname !== CHAT_SOCKET_PATH) {
      return;
    }
    const reqOrigin = request.headers.origin;
    const isAllowedLocalOrigin =
      reqOrigin &&
      this.origin.includes('localhost') &&
      reqOrigin.replace('127.0.0.1', 'localhost') === this.origin;
    if (reqOrigin && reqOrigin !== this.origin && !isAllowedLocalOrigin) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }

    this.webSocketServer.handleUpgrade(request, socket, head, (client) => {
      this.webSocketServer.emit('connection', client, request);
    });
  };

  private removeSocket(socket: WebSocket) {
    const session = this.clients.get(socket);
    if (!session) return;
    this.clients.delete(socket);
    const set = this.userSockets.get(session.userId);
    if (set) {
      set.delete(socket);
      if (set.size === 0) {
        this.userSockets.delete(session.userId);
        this.broadcastPresence(session.userId, false);
      }
    }
  }

  private accept(socket: WebSocket): void {
    socket.on('pong', () => {
      const session = this.clients.get(socket);
      if (session) session.lastPong = Date.now();
    });

    const authTimeout = setTimeout(() => {
      if (!this.clients.has(socket)) {
        socket.close(1008, 'Authentication required');
      }
    }, 8_000);
    authTimeout.unref();

    socket.on('message', (raw) => {
      void this.handleMessage(socket, raw, authTimeout).catch((err) => {
        this.reportError(err);
        socket.close(1008, 'Invalid message');
      });
    });

    socket.on('close', () => {
      clearTimeout(authTimeout);
      this.removeSocket(socket);
    });

    socket.on('error', (error) => {
      clearTimeout(authTimeout);
      this.removeSocket(socket);
      this.reportError(error);
    });
  }

  private async handleMessage(
    socket: WebSocket,
    raw: WebSocket.RawData,
    authTimeout: NodeJS.Timeout,
  ): Promise<void> {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(String(raw));
    } catch {
      socket.close(1003, 'Malformed JSON');
      return;
    }

    const event = incomingClientEventSchema.parse(parsedJson);

    if (event.type === 'subscribe') {
      const { user } = await this.auth.authenticate(event.accessToken);
      const userId = String(user.id);
      const wasOnline = this.isUserOnline(userId);

      // Clean up previous registration if socket re-subscribed
      const oldSession = this.clients.get(socket);
      if (oldSession && oldSession.userId !== userId) {
        this.removeSocket(socket);
      }

      const now = Date.now();
      const session: ClientSession = {
        userId,
        userName: user.name,
        token: event.accessToken,
        verifiedAt: now,
        lastPong: now,
        lastPing: now,
      };
      this.clients.set(socket, session);

      let set = this.userSockets.get(userId);
      if (!set) {
        set = new Set<WebSocket>();
        this.userSockets.set(userId, set);
      }
      set.add(socket);
      clearTimeout(authTimeout);

      if (!wasOnline) {
        this.broadcastPresence(userId, true);
      }

      if (socket.readyState === WebSocket.OPEN) {
        socket.send(
          JSON.stringify({
            type: 'chat.subscribed',
            userId,
            connectedAt: new Date().toISOString(),
          }),
        );
      }
      return;
    }

    const session = this.clients.get(socket);
    if (!session) {
      socket.close(1008, 'Subscribe first');
      return;
    }

    if (event.type === 'ping') {
      session.lastPong = Date.now();
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: 'chat.pong', timestamp: new Date().toISOString() }));
      }
      return;
    }

    if (event.type === 'typing') {
      this.sendToUser(String(event.peerUserId), {
        type: 'chat.typing',
        conversationId: event.conversationId,
        senderId: session.userId,
        senderName: session.userName,
        isTyping: event.isTyping,
      });
    }
  }
}
