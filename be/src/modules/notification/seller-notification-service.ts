import { AppError } from '../../shared/errors.js';
import { notificationGroups, type InventoryAdjustmentEventContext, type InventoryAdjustmentNotification, type NotificationPreference, type NotificationQuery, type SellerNotificationStore } from './seller-notification-types.js';

export function inventoryNotificationAdjustment(context: InventoryAdjustmentEventContext | null): InventoryAdjustmentNotification | null {
  if (!context?.payload) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(context.payload); } catch { return null; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const payload = parsed as Record<string, unknown>;
  const labels = { INBOUND: 'Nhập kho', OUTBOUND: 'Xuất kho', MARK_UNAVAILABLE: 'Chuyển sang không khả dụng', RESTORE: 'Khôi phục hàng khả dụng' };
  if (typeof payload.action !== 'string' || !Object.hasOwn(labels, payload.action) || typeof payload.quantity !== 'number'
    || !Number.isInteger(payload.quantity) || payload.quantity < 1 || payload.quantity > 2147483647) return null;
  const action = payload.action as InventoryAdjustmentNotification['action'];
  const prefix = `${labels[action]}: ${payload.quantity}. `;
  // Older events stored the reason in their immutable message, without a reason field.
  const reason = typeof payload.reason === 'string' && payload.reason.trim() ? payload.reason.trim()
    : context.message?.startsWith(prefix) ? context.message.slice(prefix.length).trim() : null;
  return { action, quantity: payload.quantity, reason: reason ? reason.slice(0, 350) : null };
}

export class SellerNotificationService {
  constructor(private store: SellerNotificationStore, private emailConfigured = false) {}
  list(sellerId: string, query: NotificationQuery) { return this.store.list(sellerId, query); }
  summary(sellerId: string) { return this.store.summary(sellerId); }
  async detail(sellerId: string, id: string) {
    const value = await this.store.detail(sellerId, id);
    if (!value) throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Không tìm thấy thông báo của bạn.');
    if (value.notificationType === 'InventoryAdjusted') return { ...value, inventoryAdjustment: inventoryNotificationAdjustment(await this.store.adjustmentContext(sellerId, id)) };
    return value;
  }
  async markRead(sellerId: string, id?: string) {
    if (!await this.store.markRead(sellerId, id) && id) throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Không tìm thấy thông báo của bạn.');
    return this.summary(sellerId);
  }
  async settings(sellerId: string, canManage: boolean) {
    const [stored, policy] = await Promise.all([this.store.preferences(sellerId), this.store.policy()]);
    const preferences = notificationGroups.flatMap(group => (['PUSH', 'EMAIL'] as const).map(channel => ({
      group, channel, enabled: group === 'ORDER' || (stored.find(p => p.group === group && p.channel === channel)?.enabled ?? true),
    })));
    return { preferences, emailAvailable: this.emailConfigured && policy.emailEnabled, pushAvailable: policy.pushEnabled,
      retryLimit: policy.retryLimit, canManage };
  }
  async saveSettings(sellerId: string, input: NotificationPreference[]) {
    if (input.some(p => p.group === 'ORDER' && !p.enabled)) throw new AppError(400, 'MANDATORY_NOTIFICATION', 'Không thể tắt thông báo giao dịch.');
    await this.store.savePreferences(sellerId, input);
    return this.settings(sellerId, true);
  }
}
