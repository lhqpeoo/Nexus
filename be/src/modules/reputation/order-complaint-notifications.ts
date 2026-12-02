const messages = {
  forwarded: {
    type: 'OrderComplaintForwarded',
    title: 'Khiếu nại cần người bán phản hồi',
    content: 'Support đã chuyển một khiếu nại về đơn hàng của bạn. Hãy xem và phản hồi trong 24 giờ.',
    channel: 'PUSH',
  },
  responded: {
    type: 'OrderComplaintSellerReplied',
    title: 'Người bán đã phản hồi khiếu nại',
    content: 'Hãy xem phản hồi và ghi kết quả xử lý khiếu nại.',
    channel: 'IN_APP',
  },
  resolved: {
    type: 'OrderComplaintResolved',
    title: 'Khiếu nại của bạn đã có kết quả',
    content: 'Khiếu nại về đơn hàng của bạn đã được xử lý. Bấm vào thông báo để xem chi tiết.',
    channel: 'IN_APP',
  },
} as const;

// The transition supplies the recipient and the complaint ID in the same statement.
export function complaintNotificationCtes(stage: keyof typeof messages) {
  const { type, title, content, channel } = messages[stage];
  return `
    , inbox AS (
      INSERT INTO public.notifications (user_id, event_id, notification_type, channel, title, content,
        status, mandatory, related_entity_type, related_entity_id, sent_at)
      SELECT recipient_id, gen_random_uuid(), '${type}', '${channel}', '${title}', '${content}',
        'SENT', true, 'ORDER_COMPLAINT', request_id, CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
      FROM ${stage}
      RETURNING notification_id
    ), delivery AS (
      INSERT INTO public.notification_delivery_attempts (notification_id, attempt_number, status, provider_response)
      SELECT notification_id, 1, 'SENT', 'Stored in authenticated in-app inbox' FROM inbox
    )`;
}
