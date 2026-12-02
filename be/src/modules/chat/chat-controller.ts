import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../../shared/errors.js';
import { bearer } from '../user/controllers/auth.controller.js';
import type { AuthService } from '../user/services/auth.service.js';
import {
  listConversationsQuerySchema,
  listMessagesQuerySchema,
  openConversationSchema,
  sendMessageSchema,
  updateSellerChatSettingsSchema,
} from './chat-dto.js';
import type { ChatService } from './chat-service.js';

const conversationUuidSchema = z
  .string()
  .uuid('Mã cuộc trò chuyện không hợp lệ.');

const contextPreviewQuerySchema = z.object({
  contextType: z.enum(['PRODUCT', 'ORDER', 'AUCTION']),
  contextId: z.string().trim().min(1).max(100),
});

export class ChatController {
  constructor(
    private readonly auth: AuthService,
    private readonly service: ChatService,
  ) {}

  private async authenticateUser(req: Request) {
    const { user } = await this.auth.authenticate(bearer(req));
    return user;
  }

  private async authenticateSeller(req: Request) {
    const user = await this.authenticateUser(req);
    if (!user.roles.includes('SELLER') && !user.roles.includes('ADMIN')) {
      throw new AppError(403, 'SELLER_REQUIRED', 'Chỉ tài khoản Người bán mới được phép cấu hình mục này.');
    }
    return user;
  }

  private send(res: Response, data: unknown, message: string, statusCode = 200) {
    res.status(statusCode).json({
      statusCode,
      message,
      data,
      timestamp: new Date().toISOString(),
      traceId: res.locals.traceId,
    });
  }

  listConversations = async (req: Request, res: Response) => {
    const user = await this.authenticateUser(req);
    const query = listConversationsQuerySchema.parse(req.query);
    const items = await this.service.listConversations(user.id, query);
    this.send(res, { items }, 'Đã tải danh sách hội thoại.');
  };

  getConversation = async (req: Request, res: Response) => {
    const user = await this.authenticateUser(req);
    const conversationId = conversationUuidSchema.parse(req.params.conversationId);
    const conversation = await this.service.getConversation(user.id, conversationId);
    this.send(res, { conversation }, 'Đã tải thông tin hội thoại.');
  };

  openConversation = async (req: Request, res: Response) => {
    const user = await this.authenticateUser(req);
    const input = openConversationSchema.parse(req.body);
    const result = await this.service.openConversation(user.id, input);
    this.send(
      res,
      result,
      result.created ? 'Đã khởi tạo cuộc trò chuyện mới.' : 'Đã mở cuộc trò chuyện.',
      result.created ? 201 : 200,
    );
  };

  listMessages = async (req: Request, res: Response) => {
    const user = await this.authenticateUser(req);
    const conversationId = conversationUuidSchema.parse(req.params.conversationId);
    const query = listMessagesQuerySchema.parse(req.query);
    const result = await this.service.listMessages(user.id, conversationId, query);
    this.send(res, result, 'Đã tải lịch sử tin nhắn.');
  };

  sendMessage = async (req: Request, res: Response) => {
    const user = await this.authenticateUser(req);
    const conversationId = conversationUuidSchema.parse(req.params.conversationId);
    const input = sendMessageSchema.parse(req.body);
    const result = await this.service.sendMessage(user.id, conversationId, input);
    this.send(res, result, 'Đã gửi tin nhắn.', 201);
  };

  markRead = async (req: Request, res: Response) => {
    const user = await this.authenticateUser(req);
    const conversationId = conversationUuidSchema.parse(req.params.conversationId);
    const result = await this.service.markRead(user.id, conversationId);
    this.send(res, result, 'Đã đánh dấu đã đọc tin nhắn.');
  };

  getUnreadCount = async (req: Request, res: Response) => {
    const user = await this.authenticateUser(req);
    const summary = await this.service.getUnreadSummary(user.id);
    this.send(res, summary, 'Đã tải số tin nhắn chưa đọc.');
  };

  resolveContextPreview = async (req: Request, res: Response) => {
    await this.authenticateUser(req);
    const query = contextPreviewQuerySchema.parse(req.query);
    const snapshot = await this.service.resolveContextPreview(
      query.contextType,
      query.contextId,
    );
    this.send(res, { snapshot }, 'Đã tải thông tin đính kèm.');
  };

  getPublicSellerFaqs = async (req: Request, res: Response) => {
    await this.authenticateUser(req);
    const sellerId = z.string().trim().min(1).max(100).parse(req.params.sellerId);
    const result = await this.service.getPublicSellerFaqs(sellerId);
    this.send(res, result, 'Đã tải câu hỏi thường gặp của Shop.');
  };

  getSellerSettings = async (req: Request, res: Response) => {
    const seller = await this.authenticateSeller(req);
    const settings = await this.service.getSellerSettings(seller.id);
    this.send(res, settings, 'Đã tải cấu hình tin nhắn tự động của Shop.');
  };

  updateSellerSettings = async (req: Request, res: Response) => {
    const seller = await this.authenticateSeller(req);
    const input = updateSellerChatSettingsSchema.parse(req.body);
    const settings = await this.service.updateSellerSettings(seller.id, input);
    this.send(res, settings, 'Đã lưu cấu hình tin nhắn tự động của Shop.');
  };

  authorizeUpload = async (req: Request, _res: Response, next: NextFunction) => {
    try {
      await this.authenticateUser(req);
      next();
    } catch (err) {
      next(err);
    }
  };

  uploadImage = async (req: Request, res: Response) => {
    const mime = (req.headers['content-type'] ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
    const result = await this.service.uploadImage(req.body, mime);
    this.send(res, result, 'Đã tải ảnh đính kèm lên.', 201);
  };

  readImage = async (req: Request, res: Response) => {
    const name = z.string().trim().min(1).max(120).parse(req.params.name);
    const { bytes, type } = await this.service.readLocalImage(name);
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(bytes);
  };
}
