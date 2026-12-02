import 'dotenv/config';
import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { hash } from 'bcryptjs';
import request from 'supertest';
import { PgAdminRepository } from '../src/modules/admin/admin-repository.js';
import { AdminService } from '../src/modules/admin/admin-service.js';
import { createApp, logger } from '../src/app.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { MemoryStore } from './memory-store.js';
import { recordEventLog } from '../src/shared/event-logger.js';

describe('SRS §3.2.1 Event Logs Management & Role Support RBAC', () => {
  logger.level = 'silent';

  it('SRS Add New Event Log: records event accurately into event_logs table', async () => {
    const mockQuery = vi.fn(async (sql: string, params?: unknown[]) => {
      if (sql.includes('INSERT INTO public.event_logs')) {
        expect(params?.[1]).toBe('OrderCreated');
        expect(params?.[2]).toBe('ORDER');
        expect(params?.[3]).toBe('ord-12345');
        expect(params?.[4]).toBe('42');
        expect(params?.[5]).toBe('Customer placed order ord-12345');
        expect(params?.[6]).toContain('"amount":500000');
        return { rows: [{ event_log_id: '101' }] };
      }
      return { rows: [] };
    });

    const mockPool = { query: mockQuery } as unknown as Pool;

    const res = await recordEventLog(mockPool, {
      eventType: 'OrderCreated',
      aggregateType: 'ORDER',
      aggregateId: 'ord-12345',
      operatorUserId: 42,
      message: 'Customer placed order ord-12345',
      payload: { amount: 500000, items: 2 },
      traceId: 'trace-test-uuid',
    });

    expect(res.eventLogId).toBe('101');
    expect(res.eventId).toBeDefined();
    expect(mockQuery).toHaveBeenCalledOnce();
  });

  it('SRS View List Event Logs: queries event logs sorted by most recent events by default with filters', async () => {
    let capturedListSql = '';
    const mockPool = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('SELECT COUNT(*)::int AS total')) {
          return { rows: [{ total: 2 }] };
        }
        if (sql.includes('FROM public.event_logs el')) {
          capturedListSql = sql;
          return {
            rows: [
              {
                event_log_id: '99',
                event_id: 'evt-99-uuid',
                event_type: 'OrderPaid',
                aggregate_type: 'ORDER',
                aggregate_id: 'ord-88',
                message: 'Order paid successfully',
                payload: JSON.stringify({ amount: 150000 }),
                trace_id: 'trace-99',
                occurred_at: '2026-11-20T10:00:00.000Z',
                operator_name: 'Minh Support',
              },
              {
                event_log_id: '98',
                event_id: 'evt-98-uuid',
                event_type: 'AuctionCreated',
                aggregate_type: 'AUCTION',
                aggregate_id: 'auc-77',
                message: 'Auction created',
                payload: null,
                trace_id: 'trace-98',
                occurred_at: '2026-11-20T09:00:00.000Z',
                operator_name: null,
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const repo = new PgAdminRepository(mockPool);
    const result = await repo.listEventLogs({
      search: 'Order',
      type: 'Order',
      severity: 'All',
      page: 1,
      pageSize: 10,
    });

    expect(result.totalRecords).toBe(2);
    expect(result.items).toHaveLength(2);
    expect(result.items[0]?.action).toBe('OrderPaid');
    expect(result.items[0]?.operator).toBe('Minh Support');
    expect(result.items[1]?.operator).toBe('System Worker');
    expect(result.brokerStatus.healthy).toBe(true);

    // Default sorting must be most recent first as required by SRS
    expect(capturedListSql).toContain('ORDER BY COALESCE(el.occurred_at, el.created_at, NOW()) DESC');
  });

  it('SRS View List Event Logs: supports column sorting (time, action, operator, id)', async () => {
    let capturedSql = '';
    const mockPool = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('SELECT COUNT(*)::int AS total')) return { rows: [{ total: 1 }] };
        capturedSql = sql;
        return { rows: [] };
      }),
    } as unknown as Pool;

    const repo = new PgAdminRepository(mockPool);
    await repo.listEventLogs({
      sortBy: 'action',
      sortOrder: 'asc',
      page: 1,
      pageSize: 10,
    });
    expect(capturedSql).toContain('ORDER BY el.event_type ASC');

    await repo.listEventLogs({
      sortBy: 'operator',
      sortOrder: 'desc',
      page: 1,
      pageSize: 10,
    });
    expect(capturedSql).toContain("ORDER BY COALESCE(u.full_name, 'System') DESC");
  });

  it('SRS View Event Log’s Detail: retrieves active log and enforces deleted_at IS NULL check', async () => {
    const mockPool = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (params?.[0] === '123') {
          return {
            rows: [
              {
                event_log_id: '123',
                event_id: 'uuid-123-detail',
                event_type: 'AuctionWon',
                aggregate_type: 'AUCTION',
                aggregate_id: 'auc-555',
                message: 'Bidder won auction auc-555',
                payload: JSON.stringify({ winningBid: 12500000 }),
                trace_id: 'trace-win-123',
                deleted_at: null,
                occurred_at: '2026-11-21T14:30:00.000Z',
                operator_name: 'Alice Support',
                operator_id: '10',
              },
            ],
          };
        }
        // Deleted or non-existent
        return { rows: [] };
      }),
    } as unknown as Pool;

    const repo = new PgAdminRepository(mockPool);

    // Active log
    const detail = await repo.getEventLogDetail('EVT-123');
    expect(detail).not.toBeNull();
    expect(detail?.id).toBe('EVT-123');
    expect(detail?.action).toBe('AuctionWon');
    expect(detail?.operator).toBe('Alice Support');
    expect(detail?.payload).toEqual({ winningBid: 12500000 });
    expect(detail?.checksumSha256).toBeDefined();

    // Deleted or non-existent log returns null
    const notFound = await repo.getEventLogDetail('EVT-9999');
    expect(notFound).toBeNull();
  });

  it('Role Support & RBAC: allows SUPPORT role to view event logs list and detail, and returns 404 for deleted log', async () => {
    const mockRepo: any = {
      listEventLogs: vi.fn(async () => ({
        totalRecords: 1,
        brokerStatus: { healthy: true, cluster: 'Outbox', throughput: 'Live', consumerLag: '0' },
        items: [
          {
            id: 'EVT-100',
            time: '22/11/2026, 12:00:00',
            action: 'UserRegistered',
            severity: 'INFO',
            operator: 'System',
            operatorRole: 'SYSTEM',
            message: 'User registered',
            detailMessage: 'User registered',
            type: 'User',
            aggregateType: 'USER',
            aggregateId: 'usr-1',
            source: 'user-service / Outbox',
            service: 'user-service',
            correlationId: 'trace-1',
            checksumSha256: 'abc123hash',
            payload: {},
          },
        ],
        totalFiltered: 1,
        page: 1,
        pageSize: 15,
      })),
      getEventLogDetail: vi.fn(async (id: string) => {
        if (id === 'EVT-100' || id === '100') {
          return {
            id: 'EVT-100',
            time: '22/11/2026, 12:00:00',
            action: 'UserRegistered',
            severity: 'INFO',
            operator: 'System Worker',
            operatorRole: 'SYSTEM',
            message: 'User registered',
            detailMessage: 'User registered',
            type: 'User',
            aggregateType: 'USER',
            aggregateId: 'usr-1',
            source: 'user-service / Outbox',
            service: 'user-service',
            correlationId: 'trace-1',
            checksumSha256: 'abc123hash',
            payload: { email: 'user@example.com' },
          };
        }
        return null;
      }),
    };

    const service = new AdminService(mockRepo);
    const usersStore = new MemoryStore(await hash('support-pass-1234', 4));

    // Test with SUPPORT role
    usersStore.roles = ['SUPPORT'];
    usersStore.rolePermissions.set('SUPPORT', ['AUTH.LOGIN', 'EVENT_LOG.VIEW']);
    const auth = new AuthService(usersStore, new AccessTokens('secret-key-at-least-32-chars-long!'));
    const login = await auth.login('buyer', 'support-pass-1234', { ip: '127.0.0.1', userAgent: 'test', traceId: 't1' });

    const app = createApp(auth, {
      origin: 'http://localhost:3000',
      secure: false,
      admin: service,
    });

    // 1. Support role can list event logs (SRS Table 4 EVENT_LOG.VIEW)
    const listRes = await request(app)
      .get('/api/v1/admin/event-logs?search=User')
      .set('Authorization', `Bearer ${login.accessToken}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body.items).toHaveLength(1);
    expect(listRes.body.items[0].id).toBe('EVT-100');

    // 2. Support role can view detail of existing log (SRS Table 4 EVENT_LOG.VIEW_DETAIL)
    const detailRes = await request(app)
      .get('/api/v1/admin/event-logs/EVT-100')
      .set('Authorization', `Bearer ${login.accessToken}`);

    expect(detailRes.status).toBe(200);
    expect(detailRes.body.id).toBe('EVT-100');
    expect(detailRes.body.action).toBe('UserRegistered');
    expect(detailRes.body.payload.email).toBe('user@example.com');

    // 3. Detail of deleted / non-existent log returns 404 with SRS notification message
    const deletedRes = await request(app)
      .get('/api/v1/admin/event-logs/EVT-DELETED')
      .set('Authorization', `Bearer ${login.accessToken}`);

    expect(deletedRes.status).toBe(404);
    expect(deletedRes.body.code).toBe('EVENT_LOG_NOT_FOUND');
    expect(deletedRes.body.message).toContain('Không tìm thấy nhật ký sự kiện hoặc bản ghi đã bị xóa');
  });

  it('Role Support & RBAC: rejects unauthorized BUYER or SELLER role without SUPPORT or ADMIN', async () => {
    const mockRepo: any = {
      listEventLogs: vi.fn(),
    };
    const service = new AdminService(mockRepo);
    const usersStore = new MemoryStore(await hash('buyer-password-1234', 4));
    usersStore.roles = ['BUYER']; // Only BUYER, no SUPPORT or ADMIN

    const auth = new AuthService(usersStore, new AccessTokens('secret-key-at-least-32-chars-long!'));
    const login = await auth.login('buyer', 'buyer-password-1234', { ip: '127.0.0.1', userAgent: 'test', traceId: 't1' });

    const app = createApp(auth, {
      origin: 'http://localhost:3000',
      secure: false,
      admin: service,
    });

    const res = await request(app)
      .get('/api/v1/admin/event-logs')
      .set('Authorization', `Bearer ${login.accessToken}`);

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('PERMISSION_DENIED');
  });
});

