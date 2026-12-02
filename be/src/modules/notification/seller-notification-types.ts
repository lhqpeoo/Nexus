export const notificationGroups = ['ORDER', 'AUCTION', 'PRODUCT', 'SHIPPING', 'INVENTORY', 'REPUTATION', 'ACCOUNT'] as const;
export type NotificationGroup = typeof notificationGroups[number];
export type NotificationChannel = 'PUSH' | 'EMAIL';
export interface InventoryAdjustmentNotification {
  action: 'INBOUND' | 'OUTBOUND' | 'MARK_UNAVAILABLE' | 'RESTORE'; quantity: number; reason: string | null;
}
export interface InventoryAdjustmentEventContext { payload: string | null; message: string | null }
export interface SellerNotification {
  notificationId: string; notificationType: string; group: NotificationGroup;
  channel: NotificationChannel; title: string; content: string; status: string;
  mandatory: boolean; createdAt: string; sentAt: string | null; readAt: string | null;
  retryCount: number; relatedUrl: string | null;
  inventoryAdjustment?: InventoryAdjustmentNotification | null;
}
export interface NotificationQuery { page: number; pageSize: number; q: string; group: NotificationGroup | 'ALL'; read: 'ALL' | 'READ' | 'UNREAD' }
export interface NotificationSummary { unreadCount: number; totalItems: number; version: string }
export interface NotificationPage extends NotificationSummary { items: SellerNotification[]; page: number; pageSize: number; totalPages: number; filteredItems: number }
export interface NotificationPreference { group: NotificationGroup; channel: NotificationChannel; enabled: boolean }
export interface NotificationSettings { preferences: NotificationPreference[]; emailAvailable: boolean; pushAvailable: boolean; retryLimit: number; canManage: boolean }
export interface SellerNotificationStore {
  list(sellerId: string, query: NotificationQuery): Promise<NotificationPage>;
  summary(sellerId: string): Promise<NotificationSummary>;
  detail(sellerId: string, id: string): Promise<SellerNotification | null>;
  adjustmentContext(sellerId: string, id: string): Promise<InventoryAdjustmentEventContext | null>;
  markRead(sellerId: string, id?: string): Promise<boolean>;
  preferences(sellerId: string): Promise<NotificationPreference[]>;
  savePreferences(sellerId: string, preferences: NotificationPreference[]): Promise<void>;
  policy(): Promise<{ emailEnabled: boolean; pushEnabled: boolean; retryLimit: number }>;
}
