import type { Notification } from '../../notifications/types/notification-types';

const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

export function buyerComplaintsPath(id?: string) {
  return `/buyer/orders?tab=complaints${id ? `&complaint=${encodeURIComponent(id)}` : ''}`;
}

export function complaintNotificationPath(notification: Notification) {
  const { relatedEntityId: id, relatedEntityType, notificationType } = notification;
  if (relatedEntityType !== 'ORDER_COMPLAINT' || !id || !uuid.test(id)) return;
  if (notificationType === 'OrderComplaintForwarded') return `/seller/complaints?id=${id}`;
  if (notificationType === 'OrderComplaintSellerReplied') return `/support/complaints?id=${id}`;
  if (notificationType === 'OrderComplaintResolved') return buyerComplaintsPath(id);
}
