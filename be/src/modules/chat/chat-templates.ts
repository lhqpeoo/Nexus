import type {
  AutoReplyMode,
  AutoReplyTemplate,
  AutoReplyTemplateCode,
  QuickFaqItem,
} from './chat-types.js';

export const AUTO_REPLY_TEMPLATES: AutoReplyTemplate[] = [
  {
    code: 'AWAY_DEFAULT',
    label: 'Tạm vắng mặt (Mặc định)',
    description: 'Phù hợp khi Shop tạm thời không trực máy hoặc đang ngoài giờ.',
    defaultMessage:
      'Chào bạn! Cảm ơn bạn đã nhắn tin cho Shop. Hiện tại mình đang bận hoặc tạm thời ngoại tuyến, mình sẽ phản hồi bạn trong thời gian sớm nhất nhé!',
  },
  {
    code: 'BUSY_PACKING',
    label: 'Đang đóng gói đơn hàng',
    description: 'Báo khách Shop đang bận soạn hàng tại kho và hướng dẫn để lại thông tin.',
    defaultMessage:
      'Xin chào! Hiện Shop đang tập trung đóng gói đơn hàng để kịp giao cho đơn vị vận chuyển. Bạn vui lòng để lại mã sản phẩm hoặc câu hỏi, Shop sẽ kiểm tra và trả lời bạn ngay nhé!',
  },
  {
    code: 'AFTER_HOURS',
    label: 'Ngoài giờ làm việc',
    description: 'Tự động thông báo khung giờ hoạt động của Shop cho khách.',
    defaultMessage:
      'Cảm ơn bạn đã liên hệ! Hiện tại đã ngoài khung giờ trực chat của Shop. Bạn cứ để lại lời nhắn, đội ngũ CSKH sẽ ưu tiên hỗ trợ bạn ngay đầu ca làm việc tiếp theo ạ!',
  },
  {
    code: 'QUALITY_GUARANTEE',
    label: 'Cam kết chính hãng & Bảo hành',
    description: 'Tạo sự yên tâm ngay lập tức cho khách hỏi mua hoặc đấu giá.',
    defaultMessage:
      'Chào bạn! Tất cả sản phẩm và vật phẩm đấu giá tại Shop đều cam kết chuẩn mô tả 100%, hỗ trợ đồng kiểm khi nhận hàng. Bạn cần tư vấn chi tiết mẫu nào cứ nhắn mình nhé!',
  },
  {
    code: 'CUSTOM',
    label: 'Tùy chỉnh lời chào riêng',
    description: 'Tự soạn nội dung tin nhắn tự động theo phong cách riêng của Shop.',
    defaultMessage:
      'Chào bạn! Cảm ơn bạn đã quan tâm đến sản phẩm của Shop. Mình sẽ phản hồi bạn ngay trong ít phút nữa nhé!',
  },
];

export const DEFAULT_QUICK_FAQS: QuickFaqItem[] = [
  {
    id: 'faq-stock',
    question: 'Sản phẩm này hiện còn hàng sẵn không Shop?',
    answer:
      'Dạ các sản phẩm đang hiển thị còn tồn kho trên gian hàng đều là hàng có sẵn tại kho và sẵn sàng đóng gói giao ngay trong ngày ạ!',
  },
  {
    id: 'faq-shipping',
    question: 'Đặt hàng hôm nay thì bao lâu mình nhận được?',
    answer:
      'Dạ đơn nội thành thường nhận trong 1–2 ngày làm việc, ngoại tỉnh từ 2–4 ngày tùy khu vực. Shop sẽ bàn giao cho bưu cục ngay trong ca lấy hàng gần nhất ạ.',
  },
  {
    id: 'faq-warranty',
    question: 'Chế độ bảo hành và đổi trả của Shop như thế nào?',
    answer:
      'Dạ Shop hỗ trợ đổi trả miễn phí trong 7 ngày nếu sản phẩm có lỗi từ nhà sản xuất hoặc không đúng mô tả. Bạn nhớ quay video mở hộp để được bảo vệ quyền lợi nhanh nhất nhé!',
  },
];

export function resolveTemplateMessage(
  code: AutoReplyTemplateCode,
  customMessage?: string | null,
): string {
  const trimmed = customMessage?.trim();
  if (trimmed) return trimmed;
  const found = AUTO_REPLY_TEMPLATES.find((item) => item.code === code);
  return found?.defaultMessage ?? AUTO_REPLY_TEMPLATES[0]!.defaultMessage;
}

/**
 * Checks whether `now` (evaluated in Vietnam timezone UTC+7 by default)
 * falls inside `[workStartTime, workEndTime]` (`HH:mm`).
 * Supports overnight shifts where `workEndTime < workStartTime` (e.g. `22:00` -> `06:00`).
 */
export function isWithinWorkingHours(
  workStartTime: string,
  workEndTime: string,
  now: Date = new Date(),
): boolean {
  const parseMinutes = (hhmm: string): number | null => {
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
    if (!match) return null;
    return Number(match[1]) * 60 + Number(match[2]);
  };

  const startMin = parseMinutes(workStartTime);
  const endMin = parseMinutes(workEndTime);
  if (startMin === null || endMin === null) return true;

  // Convert current time to Asia/Ho_Chi_Minh (UTC+7)
  const vnTime = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const currentMin = vnTime.getUTCHours() * 60 + vnTime.getUTCMinutes();

  if (startMin === endMin) return true;
  if (startMin < endMin) {
    return currentMin >= startMin && currentMin <= endMin;
  }
  // Overnight shift (e.g., 22:00 to 06:00)
  return currentMin >= startMin || currentMin <= endMin;
}

export function shouldTriggerAutoReply(params: {
  senderIsBuyer: boolean;
  isIncomingAutoReply: boolean;
  autoReplyEnabled: boolean;
  autoReplyMode: AutoReplyMode;
  workStartTime: string;
  workEndTime: string;
  sellerIsOnline: boolean;
  lastAutoReplyAt: string | Date | null;
  cooldownMinutes: number;
  now?: Date;
}): boolean {
  const {
    senderIsBuyer,
    isIncomingAutoReply,
    autoReplyEnabled,
    autoReplyMode,
    workStartTime,
    workEndTime,
    sellerIsOnline,
    lastAutoReplyAt,
    cooldownMinutes,
    now = new Date(),
  } = params;

  // Anti-loop: Only buyer -> seller messages can trigger seller auto-reply
  if (!senderIsBuyer || isIncomingAutoReply || !autoReplyEnabled) {
    return false;
  }

  // Cooldown guard
  if (lastAutoReplyAt) {
    const lastDate =
      lastAutoReplyAt instanceof Date ? lastAutoReplyAt : new Date(lastAutoReplyAt);
    if (Number.isFinite(lastDate.getTime())) {
      const elapsedMs = now.getTime() - lastDate.getTime();
      const cooldownMs = Math.max(1, cooldownMinutes) * 60 * 1000;
      if (elapsedMs < cooldownMs) {
        return false;
      }
    }
  }

  if (autoReplyMode === 'ALWAYS_FIRST') {
    return true;
  }

  if (autoReplyMode === 'OFFLINE_ONLY') {
    return !sellerIsOnline;
  }

  if (autoReplyMode === 'OUTSIDE_HOURS') {
    return !sellerIsOnline || !isWithinWorkingHours(workStartTime, workEndTime, now);
  }

  return false;
}
