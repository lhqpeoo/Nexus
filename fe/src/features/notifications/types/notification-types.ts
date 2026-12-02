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

export interface NotificationEnvelope<T> {
  statusCode: number;
  message: string;
  data: T;
  timestamp: string;
  traceId: string;
}
