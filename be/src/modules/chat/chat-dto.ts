import { z } from 'zod';

const numericOrUuid = z
  .string()
  .trim()
  .min(1, 'Mã định danh không được để trống.')
  .max(100, 'Mã định danh không hợp lệ.');

export const listConversationsQuerySchema = z.object({
  q: z.string().trim().max(120).optional().default(''),
  filter: z.enum(['ALL', 'UNREAD']).optional().default('ALL'),
  roleHint: z.enum(['BUYER', 'SELLER']).optional(),
});

export const openConversationSchema = z
  .object({
    targetUserId: numericOrUuid.optional(),
    roleHint: z.enum(['BUYER', 'SELLER']).optional(),
    contextType: z.enum(['PRODUCT', 'ORDER', 'AUCTION']).optional(),
    contextId: numericOrUuid.optional(),
    initialMessage: z
      .string()
      .trim()
      .max(2000, 'Tin nhắn tối đa 2.000 ký tự.')
      .optional(),
  })
  .superRefine((val, ctx) => {
    const hasTarget = Boolean(val.targetUserId && val.targetUserId.trim().length > 0 && val.targetUserId !== 'AUTO');
    const hasContext = Boolean(val.contextType && val.contextId);
    if (!hasTarget && !hasContext) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['targetUserId'],
        message: 'Cần cung cấp người nhận hoặc ngữ cảnh sản phẩm/đơn hàng/đấu giá.',
      });
    }
  });

export const listMessagesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(40),
  before: z.string().trim().max(100).optional(),
});

export const sendMessageSchema = z
  .object({
    messageType: z
      .enum(['TEXT', 'IMAGE', 'PRODUCT_CARD', 'ORDER_CARD', 'AUCTION_CARD'])
      .optional()
      .default('TEXT'),
    content: z
      .string()
      .trim()
      .max(2000, 'Nội dung tin nhắn không được vượt quá 2.000 ký tự.')
      .nullable()
      .optional(),
    attachmentUrl: z
      .string()
      .trim()
      .max(1000, 'Đường dẫn ảnh không hợp lệ.')
      .nullable()
      .optional(),
    contextType: z.enum(['PRODUCT', 'ORDER', 'AUCTION']).nullable().optional(),
    contextId: numericOrUuid.nullable().optional(),
    faqId: z.string().trim().max(80).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    const hasText = Boolean(val.content && val.content.trim().length > 0);
    const hasImage = Boolean(val.attachmentUrl && val.attachmentUrl.trim().length > 0);
    const hasContext = Boolean(val.contextType && val.contextId);
    const hasFaq = Boolean(val.faqId && val.faqId.trim().length > 0);

    if (!hasText && !hasImage && !hasContext && !hasFaq) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['content'],
        message: 'Vui lòng nhập nội dung tin nhắn, chọn ảnh hoặc đính kèm sản phẩm/đơn hàng.',
      });
    }

    if (val.messageType === 'IMAGE' && !hasImage) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['attachmentUrl'],
        message: 'Tin nhắn hình ảnh cần có đường dẫn ảnh hợp lệ.',
      });
    }
  });

export const quickFaqItemSchema = z.object({
  id: z.string().trim().min(1).max(60),
  question: z
    .string()
    .trim()
    .min(3, 'Câu hỏi nhanh tối thiểu 3 ký tự.')
    .max(160, 'Câu hỏi nhanh tối đa 160 ký tự.'),
  answer: z
    .string()
    .trim()
    .min(3, 'Câu trả lời tự động tối thiểu 3 ký tự.')
    .max(1000, 'Câu trả lời tự động tối đa 1.000 ký tự.'),
});

export const updateSellerChatSettingsSchema = z.object({
  autoReplyEnabled: z.boolean(),
  autoReplyMode: z.enum(['OFFLINE_ONLY', 'OUTSIDE_HOURS', 'ALWAYS_FIRST']),
  workStartTime: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Giờ bắt đầu phải theo định dạng HH:mm.'),
  workEndTime: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Giờ kết thúc phải theo định dạng HH:mm.'),
  selectedTemplateCode: z.enum([
    'AWAY_DEFAULT',
    'BUSY_PACKING',
    'AFTER_HOURS',
    'QUALITY_GUARANTEE',
    'CUSTOM',
  ]),
  autoReplyMessage: z
    .string()
    .trim()
    .min(5, 'Nội dung tin nhắn tự động tối thiểu 5 ký tự.')
    .max(1000, 'Nội dung tin nhắn tự động tối đa 1.000 ký tự.'),
  cooldownMinutes: z.coerce
    .number()
    .int()
    .min(1, 'Thời gian chờ tối thiểu 1 phút.')
    .max(1440, 'Thời gian chờ tối đa 1.440 phút (24 giờ).'),
  quickFaqs: z
    .array(quickFaqItemSchema)
    .max(8, 'Tối đa 8 câu hỏi thường gặp (FAQ).')
    .default([]),
});
