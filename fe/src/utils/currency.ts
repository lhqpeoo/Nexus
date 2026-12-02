/** Normalize without losing precision or performing cart price arithmetic. */
export function normalizeVnd(value: unknown): string {
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) {
    return String(value)
  }
  if (typeof value === "string" && /^(0|[1-9]\d*)(?:\.0+)?$/.test(value)) {
    return value.split(".")[0]
  }
  throw new TypeError("Số tiền VND không hợp lệ.")
}

export function formatCurrency(value: string | number): string {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(BigInt(normalizeVnd(value)))
}

/**
 * Safe numeric and currency helpers for PostgreSQL bigint/numeric fields.
 */

export function parseSafeMoney(value: string | number | null | undefined, fallback = 0): number {
  if (value === null || value === undefined) {
    return fallback;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : fallback;
  }
  const cleaned = String(value).replace(/[^\d.-]/g, '');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function formatVnd(value: string | number | null | undefined): string {
  const amount = parseSafeMoney(value, 0);
  return `${amount.toLocaleString('vi-VN')} ₫`;
}
