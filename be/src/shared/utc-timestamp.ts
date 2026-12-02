// PostgreSQL timestamp without time zone stores UTC in NEXUS. Read it as text,
// otherwise node-postgres interprets it using the backend machine's timezone.
export function utcTimestamp(value: Date | string | null | undefined): string {
  if (!value) return new Date().toISOString();
  if (value instanceof Date) return value.toISOString();
  const input = String(value).trim().replace(' ', 'T');
  if (!input) return new Date().toISOString();
  const expanded = /^\d{4}-\d{2}-\d{2}$/.test(input) ? `${input}T00:00:00` : input;
  const text = expanded.replace(/([+-]\d{2})(\d{2})$/, '$1:$2').replace(/([+-]\d{2})$/, '$1:00');
  const zoned = /(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(text) ? text : `${text}Z`;
  const parsed = new Date(zoned);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}
