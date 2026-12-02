import { AppError } from '../../shared/errors.js';
import { ProductImageRepository } from '../catalog/product-image-repository.js';
import type { ProductImageService } from '../catalog/product-image-service.js';
import { shouldTriggerAutoReply } from './chat-templates.js';
import type {
  ChatContextSnapshot,
  ChatConversationSummary,
  ChatMessageDto,
  ChatMessageType,
  ChatRealtimePublisher,
  ChatRepository,
  ListConversationsQuery,
  ListMessagesQuery,
  OpenConversationInput,
  QuickFaqItem,
  SellerChatSettingsDto,
  SendMessageInput,
  UnreadCountSummary,
  UpdateSellerChatSettingsInput,
} from './chat-types.js';

export class ChatService {
  private realtimePublisher?: ChatRealtimePublisher;
  private notificationPublisher?: (userId: string) => void;
  private readonly localImageStore = new ProductImageRepository('uploads/chat');

  constructor(
    private readonly repository: ChatRepository,
    private readonly productImages?: ProductImageService,
  ) {}

  setRealtimePublisher(publisher: ChatRealtimePublisher) {
    this.realtimePublisher = publisher;
  }

  setNotificationPublisher(publisher: (userId: string) => void) {
    this.notificationPublisher = publisher;
  }

  private enrichPresence(conv: ChatConversationSummary): ChatConversationSummary {
    const isOnline = this.realtimePublisher?.isUserOnline(conv.peer.userId) ?? false;
    return {
      ...conv,
      peer: {
        ...conv.peer,
        isOnline,
      },
    };
  }

  async listConversations(
    userId: string,
    query: ListConversationsQuery,
  ): Promise<ChatConversationSummary[]> {
    const list = await this.repository.listConversations(userId, query);
    return list.map((item) => this.enrichPresence(item));
  }

  async getConversation(
    userId: string,
    conversationUuid: string,
  ): Promise<ChatConversationSummary> {
    const conv = await this.repository.getConversationByUuid(userId, conversationUuid);
    if (!conv) {
      throw new AppError(404, 'CHAT_CONVERSATION_NOT_FOUND', 'Không tìm thấy cuộc trò chuyện.');
    }
    return this.enrichPresence(conv);
  }

  async openConversation(
    userId: string,
    input: OpenConversationInput,
  ): Promise<{
    conversation: ChatConversationSummary;
    created: boolean;
    activeContext: ChatContextSnapshot | null;
    initialMessages: ChatMessageDto[];
  }> {
    const { conversation, created } = await this.repository.openOrCreateConversation({
      initiatorUserId: userId,
      targetUserId: input.targetUserId,
      roleHint: input.roleHint,
      contextType: input.contextType,
      contextId: input.contextId,
    });

    let activeContext: ChatContextSnapshot | null = null;
    if (input.contextType && input.contextId) {
      const resolved = await this.repository.resolveContextSnapshot(
        input.contextType,
        input.contextId,
      );
      activeContext = resolved?.snapshot ?? null;
    }

    const initialMessages: ChatMessageDto[] = [];
    if (input.initialMessage && input.initialMessage.trim().length > 0) {
      const sent = await this.sendMessage(userId, conversation.conversationId, {
        messageType: activeContext
          ? activeContext.type === 'PRODUCT'
            ? 'PRODUCT_CARD'
            : activeContext.type === 'ORDER'
              ? 'ORDER_CARD'
              : 'AUCTION_CARD'
          : 'TEXT',
        content: input.initialMessage.trim(),
        contextType: input.contextType ?? null,
        contextId: input.contextId ?? null,
      });
      initialMessages.push(sent.message);
      if (sent.autoReplyMessage) {
        initialMessages.push(sent.autoReplyMessage);
      }
    }

    const refreshed =
      (await this.repository.getConversationByUuid(userId, conversation.conversationId)) ??
      conversation;

    return {
      conversation: this.enrichPresence(refreshed),
      created,
      activeContext,
      initialMessages,
    };
  }

  async listMessages(
    userId: string,
    conversationUuid: string,
    query: ListMessagesQuery,
  ): Promise<{
    conversation: ChatConversationSummary;
    items: ChatMessageDto[];
    nextCursor: string | null;
  }> {
    const res = await this.repository.listMessages(userId, conversationUuid, query);
    return {
      ...res,
      conversation: this.enrichPresence(res.conversation),
    };
  }

  async resolveContextPreview(
    contextType: 'PRODUCT' | 'ORDER' | 'AUCTION',
    contextId: string,
  ): Promise<ChatContextSnapshot | null> {
    const resolved = await this.repository.resolveContextSnapshot(contextType, contextId);
    return resolved?.snapshot ?? null;
  }

  async sendMessage(
    userId: string,
    conversationUuid: string,
    input: SendMessageInput,
  ): Promise<{
    message: ChatMessageDto;
    autoReplyMessage: ChatMessageDto | null;
    conversation: ChatConversationSummary;
  }> {
    const existingConv = await this.repository.getConversationByUuid(userId, conversationUuid);
    if (!existingConv) {
      throw new AppError(404, 'CHAT_CONVERSATION_NOT_FOUND', 'Không tìm thấy cuộc trò chuyện.');
    }

    if (existingConv.status !== 'ACTIVE') {
      throw new AppError(403, 'CHAT_CONVERSATION_LOCKED', 'Cuộc trò chuyện này hiện đã bị khóa.');
    }

    const senderIsBuyer = String(existingConv.buyerId) === String(userId);
    const recipientId = senderIsBuyer ? existingConv.sellerId : existingConv.buyerId;

    // 1. Handle Quick FAQ chip click from Buyer
    if (input.faqId && senderIsBuyer) {
      const sellerSettings = await this.repository.getSellerSettings(existingConv.sellerId);
      const matchedFaq = sellerSettings.quickFaqs.find((f) => f.id === input.faqId);
      if (matchedFaq) {
        const buyerQuestionMsg = await this.repository.createMessage({
          conversationInternalId: existingConv.internalId,
          conversationUuid: existingConv.conversationId,
          senderId: userId,
          recipientId: existingConv.sellerId,
          senderIsBuyer: true,
          messageType: 'TEXT',
          content: matchedFaq.question,
          attachmentUrl: null,
          contextType: null,
          contextEntityId: null,
          contextSnapshot: null,
          isAutoReply: false,
        });

        await this.publishMessageEvent(existingConv.conversationId, userId, buyerQuestionMsg);

        const faqReplyMsg = await this.repository.createMessage({
          conversationInternalId: existingConv.internalId,
          conversationUuid: existingConv.conversationId,
          senderId: existingConv.sellerId,
          recipientId: existingConv.buyerId,
          senderIsBuyer: false,
          messageType: 'AUTO_REPLY',
          content: matchedFaq.answer,
          attachmentUrl: null,
          contextType: null,
          contextEntityId: null,
          contextSnapshot: null,
          isAutoReply: true,
          updateAutoReplyTimestamp: true,
        });

        await this.publishMessageEvent(
          existingConv.conversationId,
          existingConv.sellerId,
          faqReplyMsg,
        );

        const updatedConv =
          (await this.repository.getConversationByUuid(userId, conversationUuid)) ?? existingConv;
        return {
          message: buyerQuestionMsg,
          autoReplyMessage: faqReplyMsg,
          conversation: this.enrichPresence(updatedConv),
        };
      }
    }

    // 2. Resolve optional Product / Order / Auction context card
    let contextEntityId: string | null = null;
    let contextSnapshot: ChatContextSnapshot | null = null;
    if (input.contextType && input.contextId) {
      const resolved = await this.repository.resolveContextSnapshot(
        input.contextType,
        input.contextId,
      );
      if (resolved) {
        contextEntityId = resolved.entityId;
        contextSnapshot = resolved.snapshot;
      }
    }

    let messageType: ChatMessageType = input.messageType ?? 'TEXT';
    if (contextSnapshot && messageType === 'TEXT' && !input.content && !input.attachmentUrl) {
      messageType =
        contextSnapshot.type === 'PRODUCT'
          ? 'PRODUCT_CARD'
          : contextSnapshot.type === 'ORDER'
            ? 'ORDER_CARD'
            : 'AUCTION_CARD';
    } else if (input.attachmentUrl && messageType === 'TEXT' && !input.content) {
      messageType = 'IMAGE';
    }

    const createdMessage = await this.repository.createMessage({
      conversationInternalId: existingConv.internalId,
      conversationUuid: existingConv.conversationId,
      senderId: userId,
      recipientId,
      senderIsBuyer,
      messageType,
      content: input.content?.trim() ? input.content.trim() : null,
      attachmentUrl: input.attachmentUrl?.trim() ? input.attachmentUrl.trim() : null,
      contextType: contextSnapshot?.type ?? null,
      contextEntityId,
      contextSnapshot,
      isAutoReply: false,
    });

    await this.publishMessageEvent(existingConv.conversationId, userId, createdMessage);

    // Record Bell Notification (`public.notifications`) with 10-minute anti-spam cooldown
    const previewText =
      createdMessage.content ||
      (createdMessage.messageType === 'IMAGE'
        ? 'Đã gửi một hình ảnh'
        : createdMessage.contextSnapshot?.title
          ? `Đã gửi thông tin: ${createdMessage.contextSnapshot.title}`
          : 'Bạn có tin nhắn mới');

    try {
      const recorded = await this.repository.recordBellNotificationIfNeeded({
        recipientUserId: recipientId,
        senderName: createdMessage.senderName,
        preview: previewText,
        conversationInternalId: existingConv.internalId,
        cooldownMinutes: 10,
      });
      if (recorded) {
        this.notificationPublisher?.(recipientId);
      }
    } catch {
      // Non-blocking notification bell persistence
    }

    // 3. Evaluate Seller Auto-Reply Engine if sender is Buyer
    let autoReplyMessage: ChatMessageDto | null = null;
    if (senderIsBuyer) {
      const sellerSettings = await this.repository.getSellerSettings(existingConv.sellerId);
      const sellerIsOnline =
        this.realtimePublisher?.isUserOnline(existingConv.sellerId) ?? false;

      const triggerAuto = shouldTriggerAutoReply({
        senderIsBuyer: true,
        isIncomingAutoReply: false,
        autoReplyEnabled: sellerSettings.autoReplyEnabled,
        autoReplyMode: sellerSettings.autoReplyMode,
        workStartTime: sellerSettings.workStartTime,
        workEndTime: sellerSettings.workEndTime,
        sellerIsOnline,
        lastAutoReplyAt: existingConv.lastAutoReplyAt,
        cooldownMinutes: sellerSettings.cooldownMinutes,
      });

      if (triggerAuto && sellerSettings.autoReplyMessage.trim().length > 0) {
        autoReplyMessage = await this.repository.createMessage({
          conversationInternalId: existingConv.internalId,
          conversationUuid: existingConv.conversationId,
          senderId: existingConv.sellerId,
          recipientId: existingConv.buyerId,
          senderIsBuyer: false,
          messageType: 'AUTO_REPLY',
          content: sellerSettings.autoReplyMessage.trim(),
          attachmentUrl: null,
          contextType: null,
          contextEntityId: null,
          contextSnapshot: null,
          isAutoReply: true,
          updateAutoReplyTimestamp: true,
        });

        await this.publishMessageEvent(
          existingConv.conversationId,
          existingConv.sellerId,
          autoReplyMessage,
        );
      }
    }

    const updatedConv =
      (await this.repository.getConversationByUuid(userId, conversationUuid)) ?? existingConv;

    return {
      message: createdMessage,
      autoReplyMessage,
      conversation: this.enrichPresence(updatedConv),
    };
  }

  private async publishMessageEvent(
    conversationUuid: string,
    actorUserId: string,
    message: ChatMessageDto,
  ) {
    if (!this.realtimePublisher) return;
    const conv = await this.repository.getConversationByUuid(actorUserId, conversationUuid);
    if (!conv) return;

    const [buyerConv, sellerConv, buyerUnread, sellerUnread] = await Promise.all([
      this.repository.getConversationByUuid(conv.buyerId, conversationUuid),
      this.repository.getConversationByUuid(conv.sellerId, conversationUuid),
      this.repository.getUnreadSummary(conv.buyerId),
      this.repository.getUnreadSummary(conv.sellerId),
    ]);

    if (!buyerConv || !sellerConv) return;

    this.realtimePublisher.publishMessageCreated({
      conversation: this.enrichPresence(conv),
      buyerConversation: this.enrichPresence(buyerConv),
      sellerConversation: this.enrichPresence(sellerConv),
      message,
      buyerUnread,
      sellerUnread,
    });
  }

  async markRead(
    userId: string,
    conversationUuid: string,
  ): Promise<{
    updatedCount: number;
    readAt: string;
    conversation: ChatConversationSummary;
    unread: UnreadCountSummary;
  }> {
    const result = await this.repository.markConversationRead(userId, conversationUuid);
    if (!result) {
      throw new AppError(404, 'CHAT_CONVERSATION_NOT_FOUND', 'Không tìm thấy cuộc trò chuyện.');
    }

    const unread = await this.repository.getUnreadSummary(userId);
    const enrichedConv = this.enrichPresence(result.conversation);

    this.realtimePublisher?.publishConversationRead({
      conversationUuid,
      readerUserId: userId,
      peerUserId: enrichedConv.peer.userId,
      readAt: result.readAt,
      readerUnread: unread,
    });

    return {
      updatedCount: result.updatedCount,
      readAt: result.readAt,
      conversation: enrichedConv,
      unread,
    };
  }

  async getUnreadSummary(userId: string): Promise<UnreadCountSummary> {
    return this.repository.getUnreadSummary(userId);
  }

  async getSellerSettings(sellerId: string): Promise<SellerChatSettingsDto> {
    return this.repository.getSellerSettings(sellerId);
  }

  async updateSellerSettings(
    sellerId: string,
    input: UpdateSellerChatSettingsInput,
  ): Promise<SellerChatSettingsDto> {
    return this.repository.saveSellerSettings(sellerId, input);
  }

  async getPublicSellerFaqs(sellerUserOrUuid: string): Promise<{
    sellerId: string;
    sellerName: string;
    quickFaqs: QuickFaqItem[];
  }> {
    const result = await this.repository.getPublicSellerFaqs(sellerUserOrUuid);
    if (!result) {
      throw new AppError(404, 'SELLER_NOT_FOUND', 'Không tìm thấy thông tin gian hàng.');
    }
    return result;
  }

  async uploadImage(bytes: unknown, mime: string): Promise<{ imageUrl: string }> {
    if (!Buffer.isBuffer(bytes) || bytes.length === 0 || bytes.length > 5 * 1024 * 1024) {
      throw new AppError(400, 'INVALID_IMAGE', 'Chọn ảnh JPG, PNG hoặc WebP, tối đa 5 MB.');
    }
    const png =
      bytes.length >= 24 &&
      bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
    const jpeg =
      bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const webp =
      bytes.length >= 16 &&
      bytes.toString('ascii', 0, 4) === 'RIFF' &&
      bytes.toString('ascii', 8, 12) === 'WEBP';
    const extension =
      png && mime === 'image/png'
        ? 'png'
        : jpeg && mime === 'image/jpeg'
          ? 'jpg'
          : webp && mime === 'image/webp'
            ? 'webp'
            : null;
    if (!extension) {
      throw new AppError(
        400,
        'INVALID_IMAGE',
        'Nội dung file không phải ảnh JPG, PNG hoặc WebP hợp lệ.',
      );
    }

    if (this.productImages) {
      try {
        const uploaded = await this.productImages.upload(bytes, mime);
        return { imageUrl: uploaded.imageUrl };
      } catch (err) {
        if (!(err instanceof AppError && err.code === 'IMAGE_UPLOAD_UNAVAILABLE')) {
          throw err;
        }
      }
    }

    const fileName = await this.localImageStore.save(bytes, extension);
    return { imageUrl: `/api/v1/chat/images/${fileName}` };
  }

  async readLocalImage(name: string): Promise<{ bytes: Buffer; type: string }> {
    const bytes = await this.localImageStore.read(name);
    const type = name.endsWith('.png')
      ? 'image/png'
      : name.endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg';
    return { bytes, type };
  }
}
