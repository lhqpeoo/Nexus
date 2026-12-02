import { describe, expect, it, vi } from 'vitest';
import type pg from 'pg';
import { PgAdminRepository } from '../src/modules/admin/admin-repository.js';

describe('Admin shipping statistics use database counts', () => {
  it.each([
    { total_shipments: 0, active_shipments: 0, delivered_count: 0, delivered_today: 0, issues_count: 0 },
    { total_shipments: 18, active_shipments: 7, delivered_count: 8, delivered_today: 0, issues_count: 3 },
  ])('preserves real counts including zero: %j', async summary => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [summary] }).mockResolvedValueOnce({ rows: [] });
    const repository = new PgAdminRepository({ query } as unknown as pg.Pool);
    const result = await repository.getShippingStats();
    expect(result.activeShipments).toBe(summary.active_shipments);
    expect(result.deliveredCount).toBe(summary.delivered_count);
    expect(result.deliveredToday).toBe(summary.delivered_today);
    expect(result.issuesCount).toBe(summary.issues_count);
    expect(result.issuesAttention).toBe(summary.issues_count);
    expect(result.totalShipments).toBe(summary.total_shipments);
    expect(result.successRate).toBe(summary.delivered_count ? 72.7 : 0);
    expect(result.activeChange).toBe('');
    expect(result.successRateChange).toBe('');
  });
});
