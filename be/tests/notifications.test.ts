import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { hash } from 'bcryptjs';
import type { Notification, NotificationStore } from '../src/modules/notifications/notification-types.js';
import { NotificationService } from '../src/modules/notifications/notification-service.js';
import { MemoryStore } from './memory-store.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { createApp, logger } from '../src/app.js';

const meta = { ip: '127.0.0.1', userAgent: 'notification-test', traceId: 'notification-test' };
const origin = 'http://localhost:8443';

class MemoryNotificationStore implements NotificationStore {
  rows: Array<Notification & { userId: string }> = [
    { notificationId: '1', userId: '1', title: 'Đơn hàng mới', content: 'Đơn hàng đang được xử lý.', notificationType: 'ORDER', readAt: null, createdAt: '2026-10-28T12:00:00.000Z' },
    { notificationId: '2', userId: '1', title: 'Cập nhật hệ thống', content: 'Thông tin cho người dùng.', notificationType: 'SYSTEM', readAt: '2026-10-28T13:00:00.000Z', createdAt: '2026-10-28T13:00:00.000Z' },
    { notificationId: '3', userId: '2', title: 'Riêng tư', content: 'Không thuộc tài khoản hiện tại.', notificationType: 'SYSTEM', readAt: null, createdAt: '2026-10-28T14:00:00.000Z' },
  ];

  async list(userId: string) {
    return this.rows.filter(row => row.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(({ userId: _userId, ...notification }) => notification);
  }

  async markRead(userId: string, notificationId: string) {
    const row = this.rows.find(item => item.userId === userId && item.notificationId === notificationId);
    if (!row) return null;
    row.readAt ??= '2026-10-29T00:00:00.000Z';
    const { userId: _userId, ...notification } = row;
    return notification;
  }

  async markAllRead(userId: string) {
    const unread = this.rows.filter(row => row.userId === userId && row.readAt === null);
    for (const row of unread) row.readAt = '2026-10-29T00:00:00.000Z';
    return unread.length;
  }
}

let store: MemoryNotificationStore;
let service: NotificationService;

beforeEach(() => {
  logger.level = 'silent';
  store = new MemoryNotificationStore();
  service = new NotificationService(store);
});

async function fixture() {
  const authStore = new MemoryStore(await hash('notification-test-password', 4));
  const auth = new AuthService(authStore, new AccessTokens('isolated-notification-test-secret-'.repeat(3)));
  const session = await auth.login('buyer', 'notification-test-password', meta);
  const app = createApp(auth, { origin, secure: false, notifications: service });
  const api = (method: 'get' | 'patch', path: string) =>
    request(app)[method](`/api/v1/notifications${path}`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .set('Origin', origin)
      .set('X-Nexus-Request', '1');
  return { app, api };
}

describe('Notification API account isolation', () => {
  it('requires authentication and returns only the authenticated user notifications newest first', async () => {
    const { app, api } = await fixture();
    expect((await request(app).get('/api/v1/notifications')).status).toBe(401);
    const response = await api('get', '');
    expect(response.status).toBe(200);
    expect(response.body.data.map((item: Notification) => item.notificationId)).toEqual(['2', '1']);
    expect(JSON.stringify(response.body)).not.toContain('Không thuộc tài khoản hiện tại.');
  });

  it('marks only owned notifications as read and reports foreign IDs as not found', async () => {
    const { api } = await fixture();
    const marked = await api('patch', '/1/read').send({});
    expect(marked.status).toBe(200);
    expect(marked.body.data.readAt).toBeTruthy();
    expect((await api('patch', '/3/read').send({})).status).toBe(404);
    expect((await api('patch', '/0/read').send({})).status).toBe(400);
    expect((await api('patch', '/9223372036854775808/read').send({})).status).toBe(400);
  });

  it('marks only the authenticated user unread notifications as read', async () => {
    const { api } = await fixture();
    const result = await api('patch', '/read-all').send({});
    expect(result.status).toBe(200);
    expect(result.body.data.updatedCount).toBe(1);
    expect(store.rows.find(item => item.notificationId === '3')?.readAt).toBeNull();
  });
});
