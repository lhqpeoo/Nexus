import { z } from 'zod';
import { notificationGroups } from './seller-notification-types.js';
export const notificationIdDto = z.uuid();
export const notificationQueryDto = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
  q: z.string().trim().max(120).default(''),
  group: z.enum(['ALL', ...notificationGroups]).default('ALL'),
  read: z.enum(['ALL', 'READ', 'UNREAD']).default('ALL'),
}).strict();
export const preferencesDto = z.object({ preferences: z.array(z.object({
  group: z.enum(notificationGroups), channel: z.enum(['PUSH', 'EMAIL']), enabled: z.boolean(),
}).strict()).length(notificationGroups.length * 2) }).strict().superRefine(({ preferences }, ctx) => {
  if (new Set(preferences.map(p => `${p.group}:${p.channel}`)).size !== notificationGroups.length * 2)
    ctx.addIssue({ code: 'custom', path: ['preferences'], message: 'Mỗi nhóm và kênh chỉ được xuất hiện một lần.' });
  if (preferences.some(p => p.group === 'ORDER' && !p.enabled))
    ctx.addIssue({ code: 'custom', path: ['preferences'], message: 'Không thể tắt thông báo giao dịch đơn hàng và thanh toán.' });
});
