import { describe, expect, it } from 'vitest';
import { utcTimestamp } from '../src/shared/utc-timestamp.js';
describe('UTC database timestamp serialization', () => {
  it('treats timestamp text without timezone as UTC instead of backend local time', () => {
    expect(utcTimestamp('2026-11-02 17:54:36.979779')).toBe('2026-11-02T17:54:36.979Z');
    expect(utcTimestamp('2026-11-02T17:54:36')).toBe('2026-11-02T17:54:36.000Z');
  });
  it('preserves timezone-aware timestamp values without adding a second offset', () => {
    expect(utcTimestamp('2026-11-02T17:54:36.979Z')).toBe('2026-11-02T17:54:36.979Z');
    expect(utcTimestamp('2026-11-03T00:54:36.979+07:00')).toBe('2026-11-02T17:54:36.979Z');
    expect(utcTimestamp('2026-11-02 17:54:36.979+00')).toBe('2026-11-02T17:54:36.979Z');
  });
  it('supports known Date instants and rejects invalid timestamp text', () => {
    expect(utcTimestamp(new Date('2026-11-02T17:54:36.979Z'))).toBe('2026-11-02T17:54:36.979Z');
    expect(utcTimestamp('2026-11-02')).toBe('2026-11-02T00:00:00.000Z');
    expect(() => utcTimestamp('invalid')).toThrow();
  });
});
