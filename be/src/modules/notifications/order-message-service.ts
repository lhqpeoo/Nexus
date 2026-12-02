import type { PoolClient } from 'pg';

// Called with the existing order transaction so documents and messages commit together.
export class OrderMessageService {
  constructor(private readonly db: PoolClient) {}

  async send(userId: string, eventId: string, type: string, title: string, content: string,
    entity?: { type: string; id: string }) {
    const { rows } = await this.db.query<{ id: string }>(
      `INSERT INTO notifications(user_id,event_id,notification_type,channel,title,content,status,mandatory,
        related_entity_type,related_entity_id,sent_at)
       VALUES($1::bigint,$2,$3,'IN_APP',$4,$5,'SENT',true,$6,$7::bigint,CURRENT_TIMESTAMP)
       RETURNING notification_id::text AS id`,
      [userId,eventId,type,title,content,entity?.type ?? null,entity?.id ?? null],
    );
    await this.db.query(
      `INSERT INTO notification_delivery_attempts(notification_id,attempt_number,status,provider_response)
       VALUES($1::bigint,1,'SENT','Stored in authenticated in-app inbox')`,[rows[0]!.id],
    );
  }
}
