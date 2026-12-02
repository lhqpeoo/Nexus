import { randomUUID } from 'node:crypto';
import type pg from 'pg';

export interface EventMessageInput {
  eventId?: string;
  eventType: string; // From Table 5: UserRegistered, OrderCreated, AuctionCreated, etc.
  aggregateType: string; // e.g. USER, PRODUCT, ORDER, AUCTION, SHIPMENT, NOTIFICATION, SYSTEM
  aggregateId: string;
  operatorUserId?: string | number | null;
  message?: string;
  payload?: Record<string, unknown> | string | null;
  traceId?: string | null;
  occurredAt?: Date;
}

/**
 * Automated Event Logging Function (SRS §3.2.1 Add New Event Log)
 * Captures published domain event messages automatically and inserts an immutable event log record into `event_logs`.
 */
export async function recordEventLog(
  clientOrPool: pg.Pool | pg.PoolClient,
  event: EventMessageInput
): Promise<{ eventLogId: string; eventId: string }> {
  const eventId = event.eventId || randomUUID();
  const serializedPayload =
    typeof event.payload === 'object' && event.payload !== null
      ? JSON.stringify(event.payload)
      : (event.payload as string) || null;

  const res = await clientOrPool.query<{ event_log_id: string }>(
    `
    INSERT INTO public.event_logs (
      event_id,
      event_type,
      aggregate_type,
      aggregate_id,
      operator_user_id,
      message,
      payload,
      trace_id,
      occurred_at,
      created_at
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9, NOW()), NOW())
    RETURNING event_log_id::text
    `,
    [
      eventId,
      event.eventType,
      event.aggregateType.toUpperCase(),
      event.aggregateId,
      event.operatorUserId ? String(event.operatorUserId) : null,
      event.message ?? `${event.eventType} emitted for ${event.aggregateType} #${event.aggregateId}`,
      serializedPayload,
      event.traceId ?? null,
      event.occurredAt ?? null,
    ]
  );

  return {
    eventLogId: res.rows[0]!.event_log_id,
    eventId,
  };
}

