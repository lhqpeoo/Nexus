/**
 * Safe numeric and bigint parsing helpers for PostgreSQL rows.
 * Prevents string concatenation bugs when pg returns bigint/numeric as strings.
 */

export function parseNumericToNumber(value: string | number | null | undefined, fallback = 0): number {
  if (value === null || value === undefined) {
    return fallback;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : fallback;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function normalizeBigIntId(value: string | number | bigint | null | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value).trim();
}

/** Preserve precision when calculating whole-VND cart totals. */
export function wholeVnd(value: string): bigint {
  if (!/^(0|[1-9]\d*)(?:\.0+)?$/.test(value)) throw new Error('Invalid VND amount');
  return BigInt(value.split('.')[0]!);
}
