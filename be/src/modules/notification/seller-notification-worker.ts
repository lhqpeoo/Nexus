import { PgSellerNotificationStore } from './seller-notification-repository.js';
import { SellerNotificationEventRepository } from './seller-notification-event-repository.js';
import { sellerNotificationEvents } from './seller-notification-events.js';

export class SellerNotificationWorker {
  constructor(private events: Pick<SellerNotificationEventRepository, keyof SellerNotificationEventRepository>, private queueEmail = false, private now = () => Date.now()) {}
  async tick() {
    return this.events.transaction(async db => {
      if (!await this.events.lock(db)) return;
      const store = new PgSellerNotificationStore(db);
      const policy = await store.policy();
      for (const event of await this.events.pending(db)) {
        const recipient = await this.events.recipient(db, event);
        const rule = sellerNotificationEvents[event.eventType]!;
        if (recipient) {
          const preferences = await store.preferences(recipient.sellerId);
          const enabled = (channel: 'PUSH' | 'EMAIL') => rule.group === 'ORDER' ||
            (preferences.find(p => p.group === rule.group && p.channel === channel)?.enabled ?? true);
          if (policy.pushEnabled && enabled('PUSH')) await this.events.insert(db, event, recipient, 'PUSH', 'SENT');
          // Old events are useful history but must never trigger a burst of retrospective email.
          const age = this.now() - event.createdAt.getTime();
          if (this.queueEmail && policy.emailEnabled && enabled('EMAIL') && age >= 0 && age < 5 * 60_000)
            await this.events.insert(db, event, recipient, 'EMAIL', 'PENDING');
        }
        await this.events.complete(db, event);
      }
    });
  }
}
