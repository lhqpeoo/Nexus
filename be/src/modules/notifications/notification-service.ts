import { AppError } from '../../shared/errors.js';
import type { NotificationStore } from './notification-types.js';
import type { PgAdminNotificationStore } from './admin-notification-repository.js';

export class NotificationService {
  constructor(private readonly store: NotificationStore, readonly admin?: PgAdminNotificationStore) {}

  list(userId: string) {
    return this.store.list(userId);
  }

  async markRead(userId: string, notificationId: string) {
    const notification = await this.store.markRead(userId, notificationId);
    if (!notification) {
      throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Không tìm thấy thông báo.');
    }
    return notification;
  }

  markAllRead(userId: string) {
    return this.store.markAllRead(userId);
  }
}
