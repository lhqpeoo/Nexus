export interface Notification {
  notificationId: string;
  title: string;
  content: string;
  notificationType: string;
  relatedEntityType?: string | null;
  relatedEntityId?: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationStore {
  list(userId: string): Promise<Notification[]>;
  markRead(userId: string, notificationId: string): Promise<Notification | null>;
  markAllRead(userId: string): Promise<number>;
}
