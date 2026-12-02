import express from 'express';
import type { ErrorRequestHandler } from 'express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import { adminNotificationRouter } from '../src/modules/notifications/admin-notification-routes.js';
import { AppError } from '../src/shared/errors.js';
import type { AuthService } from '../src/modules/user/services/auth.service.js';

function fixture(role = 'ADMIN', permissions = ['NOTIFICATION.VIEW']) {
  const auth = { authenticate: vi.fn().mockResolvedValue({ user: { id: '11', roles: [role], permissions } }) };
  const store = {
    list: vi.fn().mockResolvedValue({ items: [], totalItems: 0, page: 1, pageSize: 10 }),
    recipients: vi.fn().mockResolvedValue([]),
    detail: vi.fn().mockResolvedValue({ title: 'Existing notification' }),
    broadcast: vi.fn().mockResolvedValue({ count: 2 }),
    resend: vi.fn().mockResolvedValue({ status: 'SENT' }),
  };
  const app = express();
  app.use(express.json());
  app.use(adminNotificationRouter(auth as unknown as AuthService, store));
  const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    res.sendStatus(error instanceof AppError ? error.status : error instanceof ZodError ? 400 : 500);
  };
  app.use(errorHandler);
  return { api: request(app), store };
}

describe('Admin notification routes', () => {
  it('denies users outside Admin and Admin sessions without access', async () => {
    for (const { api, store } of [fixture('SELLER'), fixture('ADMIN', [])]) {
      expect((await api.get('/').set('Authorization', 'Bearer test')).status).toBe(403);
      expect((await api.get('/recipients?search=buyer').set('Authorization', 'Bearer test')).status).toBe(403);
      expect((await api.post('/broadcast').set('Authorization', 'Bearer test').send({})).status).toBe(403);
      expect(store.list).not.toHaveBeenCalled();
      expect(store.recipients).not.toHaveBeenCalled();
      expect(store.broadcast).not.toHaveBeenCalled();
    }
  });

  it('looks up recipients and requires a valid ID when sending to one account', async () => {
    const { api, store } = fixture();
    const input = { requestId: randomUUID(), audience: 'USER', title: 'Announcement', content: 'Message' };
    const recipientId = randomUUID();
    const find = (search: string) => api.get('/recipients').query({ search }).set('Authorization', 'Bearer test');
    const send = (data: object) => api.post('/broadcast').set('Authorization', 'Bearer test').send(data);
    expect((await find('a')).status).toBe(400);
    expect((await find(' buyer ')).status).toBe(200);
    expect(store.recipients).toHaveBeenCalledExactlyOnceWith('buyer');
    expect((await send(input)).status).toBe(400);
    expect((await send({ ...input, recipientId: '123' })).status).toBe(400);
    expect((await send({ ...input, audience: 'ALL', recipientId })).status).toBe(400);
    expect(store.broadcast).not.toHaveBeenCalled();
    expect((await send({ ...input, recipientId })).status).toBe(201);
    expect(store.broadcast).toHaveBeenCalledExactlyOnceWith('11', { ...input, recipientId });
  });

  it('passes the authenticated actor and a validated request ID to both mutations', async () => {
    const { api, store } = fixture();
    const input = { requestId: randomUUID(), audience: 'SELLERS', title: 'Announcement', content: 'Message' };
    const id = randomUUID();
    expect((await api.get('/?page=2').set('Authorization', 'Bearer test')).status).toBe(200);
    expect(store.list).toHaveBeenCalledWith({ search: '', channel: '', status: '', page: 2 });
    expect((await api.get(`/${id}`).set('Authorization', 'Bearer test')).status).toBe(200);
    expect((await api.post('/broadcast').set('Authorization', 'Bearer test').send(input)).status).toBe(201);
    expect(store.broadcast).toHaveBeenCalledWith('11', input);
    expect((await api.post(`/${id}/resend`).set('Authorization', 'Bearer test').send({ requestId: 'invalid' })).status).toBe(400);
    expect(store.resend).not.toHaveBeenCalled();
    expect((await api.post(`/${id}/resend`).set('Authorization', 'Bearer test').send({ requestId: input.requestId })).status).toBe(200);
    expect(store.resend).toHaveBeenCalledWith('11', id, input.requestId);
  });
});
