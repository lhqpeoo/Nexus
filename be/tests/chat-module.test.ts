import { describe, expect, it, vi } from 'vitest';
import { ChatService } from '../src/modules/chat/chat-service.js';
import {
  openConversationSchema,
  sendMessageSchema,
  updateSellerChatSettingsSchema,
} from '../src/modules/chat/chat-dto.js';
import {
  AUTO_REPLY_TEMPLATES,
  DEFAULT_QUICK_FAQS,
  isWithinWorkingHours,
  shouldTriggerAutoReply,
} from '../src/modules/chat/chat-templates.js';
import { sellerNotificationEvents } from '../src/modules/notification/seller-notification-events.js';
import type {
  ChatConversationSummary,
  ChatMessageDto,
  ChatRealtimePublisher,
  ChatRepository,
  SellerChatSettingsDto,
} from '../src/modules/chat/chat-types.js';

const convUuid = 'a1b2c3d4-e5f6-4890-abcd-ef1234567890';
const sellerUuid = '22222222-2222-4222-8222-222222222222';
const productUuid = '33333333-3333-4333-8333-333333333333';

function createMockConversation(
  overrides: Partial<ChatConversationSummary> = {},
): ChatConversationSummary {
  return {
    internalId: '10',
    conversationId: convUuid,
    buyerId: '1',
    sellerId: '2',
    viewerRole: 'BUYER',
    peer: {
      userId: '2',
      uuid: sellerUuid,
      username: 'nexus_shop',
      fullName: 'Nexus Official Store',
      trustLevel: 'HIGH',
      reputationScore: 98,
      isOnline: false,
    },
    lastMessagePreview: 'Xin chào Shop!',
    lastMessageType: 'TEXT',
    lastMessageSenderId: '1',
    lastMessageAt: new Date().toISOString(),
    unreadCount: 0,
    buyerUnreadCount: 0,
    sellerUnreadCount: 1,
    buyerLastReadAt: null,
    sellerLastReadAt: null,
    lastAutoReplyAt: null,
    status: 'ACTIVE',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function createMockSellerSettings(
  overrides: Partial<SellerChatSettingsDto> = {},
): SellerChatSettingsDto {
  return {
    sellerId: '2',
    autoReplyEnabled: true,
    autoReplyMode: 'OFFLINE_ONLY',
    workStartTime: '08:00',
    workEndTime: '22:00',
    selectedTemplateCode: 'AWAY_DEFAULT',
    autoReplyMessage:
      'Chào bạn! Cảm ơn bạn đã nhắn tin cho Shop. Hiện tại mình đang tạm ngoại tuyến, mình sẽ phản hồi bạn sớm nhất nhé!',
    cooldownMinutes: 60,
    quickFaqs: DEFAULT_QUICK_FAQS,
    updatedAt: new Date().toISOString(),
    templates: AUTO_REPLY_TEMPLATES,
    ...overrides,
  };
}

function createFixture() {
  const baseConv = createMockConversation();

  const repo: ChatRepository = {
    listConversations: vi.fn().mockResolvedValue([baseConv]),
    getConversationByUuid: vi.fn().mockResolvedValue(baseConv),
    openOrCreateConversation: vi.fn().mockResolvedValue({
      conversation: baseConv,
      created: true,
    }),
    listMessages: vi.fn().mockResolvedValue({
      conversation: baseConv,
      items: [],
      nextCursor: null,
    }),
    resolveContextSnapshot: vi.fn().mockResolvedValue({
      entityId: '99',
      snapshot: {
        type: 'PRODUCT',
        entityId: productUuid,
        code: 'macbook-pro-m3',
        title: 'MacBook Pro 14 M3 Pro Chính Hãng',
        subtitle: 'Sản phẩm đang quan tâm',
        price: 45990000,
        status: 'ACTIVE',
        thumbnailUrl: 'https://example.com/macbook.jpg',
        targetUrl: '#/products/macbook-pro-m3',
      },
    }),
    createMessage: vi.fn().mockImplementation(async (params) => {
      const msg: ChatMessageDto = {
        messageId: params.isAutoReply
          ? 'f2222222-2222-4222-8222-222222222222'
          : 'f1111111-1111-4111-8111-111111111111',
        conversationId: params.conversationUuid,
        senderId: params.senderId,
        senderName: params.senderIsBuyer ? 'Buyer Test' : 'Nexus Official Store',
        messageType: params.messageType,
        content: params.content,
        attachmentUrl: params.attachmentUrl,
        contextType: params.contextType,
        contextSnapshot: params.contextSnapshot,
        isAutoReply: params.isAutoReply,
        readAt: null,
        createdAt: new Date().toISOString(),
      };
      return msg;
    }),
    markConversationRead: vi.fn().mockResolvedValue({
      updatedCount: 2,
      readAt: new Date().toISOString(),
      conversation: { ...baseConv, unreadCount: 0, buyerUnreadCount: 0 },
    }),
    getUnreadSummary: vi.fn().mockResolvedValue({
      totalUnread: 2,
      buyerUnread: 1,
      sellerUnread: 1,
      unreadConversations: 2,
    }),
    getSellerSettings: vi.fn().mockResolvedValue(createMockSellerSettings()),
    saveSellerSettings: vi.fn().mockImplementation(async (_sellerId, input) =>
      createMockSellerSettings({ ...input }),
    ),
    getPublicSellerFaqs: vi.fn().mockResolvedValue({
      sellerId: '2',
      sellerName: 'Nexus Official Store',
      quickFaqs: DEFAULT_QUICK_FAQS,
    }),
    recordBellNotificationIfNeeded: vi.fn().mockResolvedValue(true),
  };

  const realtimePublisher: ChatRealtimePublisher = {
    isUserOnline: vi.fn().mockReturnValue(false),
    publishMessageCreated: vi.fn(),
    publishConversationRead: vi.fn(),
  };

  const service = new ChatService(repo);
  service.setRealtimePublisher(realtimePublisher);

  return { repo, realtimePublisher, service };
}

describe('Buyer <-> Seller Chat & Auto-Reply Engine', () => {
  it('registers ChatMessageReceived in sellerNotificationEvents for Seller Notification Bell', () => {
    expect(sellerNotificationEvents.ChatMessageReceived).toBeDefined();
    expect(sellerNotificationEvents.ChatMessageReceived?.group).toBe('ACCOUNT');
  });

  it('evaluates working hours and auto-reply rules accurately with anti-loop and cooldown protection', () => {
    // 10:00 Vietnam time (03:00 UTC)
    const morningVn = new Date('2026-11-12T03:00:00.000Z');
    // 23:30 Vietnam time (16:30 UTC)
    const lateNightVn = new Date('2026-11-12T16:30:00.000Z');

    expect(isWithinWorkingHours('08:00', '22:00', morningVn)).toBe(true);
    expect(isWithinWorkingHours('08:00', '22:00', lateNightVn)).toBe(false);

    // Anti-loop: Seller messages or incoming auto-replies NEVER trigger auto-reply
    expect(
      shouldTriggerAutoReply({
        senderIsBuyer: false,
        isIncomingAutoReply: false,
        autoReplyEnabled: true,
        autoReplyMode: 'ALWAYS_FIRST',
        workStartTime: '08:00',
        workEndTime: '22:00',
        sellerIsOnline: false,
        lastAutoReplyAt: null,
        cooldownMinutes: 60,
        now: morningVn,
      }),
    ).toBe(false);

    // OFFLINE_ONLY: triggers when seller is offline, suppressed when seller is online
    expect(
      shouldTriggerAutoReply({
        senderIsBuyer: true,
        isIncomingAutoReply: false,
        autoReplyEnabled: true,
        autoReplyMode: 'OFFLINE_ONLY',
        workStartTime: '08:00',
        workEndTime: '22:00',
        sellerIsOnline: false,
        lastAutoReplyAt: null,
        cooldownMinutes: 60,
        now: morningVn,
      }),
    ).toBe(true);

    expect(
      shouldTriggerAutoReply({
        senderIsBuyer: true,
        isIncomingAutoReply: false,
        autoReplyEnabled: true,
        autoReplyMode: 'OFFLINE_ONLY',
        workStartTime: '08:00',
        workEndTime: '22:00',
        sellerIsOnline: true,
        lastAutoReplyAt: null,
        cooldownMinutes: 60,
        now: morningVn,
      }),
    ).toBe(false);

    // Cooldown guard: suppresses if last auto-reply was 15 minutes ago and cooldown is 60 minutes
    const fifteenMinAgo = new Date(morningVn.getTime() - 15 * 60 * 1000).toISOString();
    expect(
      shouldTriggerAutoReply({
        senderIsBuyer: true,
        isIncomingAutoReply: false,
        autoReplyEnabled: true,
        autoReplyMode: 'ALWAYS_FIRST',
        workStartTime: '08:00',
        workEndTime: '22:00',
        sellerIsOnline: false,
        lastAutoReplyAt: fifteenMinAgo,
        cooldownMinutes: 60,
        now: morningVn,
      }),
    ).toBe(false);
  });

  it('validates DTO schemas for opening conversation, sending messages, and updating seller settings', () => {
    const validOpen = openConversationSchema.parse({
      targetUserId: sellerUuid,
      roleHint: 'BUYER',
      contextType: 'PRODUCT',
      contextId: productUuid,
    });
    expect(validOpen.contextType).toBe('PRODUCT');

    expect(() =>
      sendMessageSchema.parse({
        messageType: 'TEXT',
        content: '   ',
      }),
    ).toThrow();

    const validSend = sendMessageSchema.parse({
      messageType: 'TEXT',
      content: 'Shop ơi còn hàng không ạ?',
    });
    expect(validSend.content).toBe('Shop ơi còn hàng không ạ?');

    const validSettings = updateSellerChatSettingsSchema.parse({
      autoReplyEnabled: true,
      autoReplyMode: 'OUTSIDE_HOURS',
      workStartTime: '08:30',
      workEndTime: '21:30',
      selectedTemplateCode: 'BUSY_PACKING',
      autoReplyMessage: 'Shop đang đóng gói hàng, sẽ trả lời bạn ngay nhé!',
      cooldownMinutes: 45,
      quickFaqs: DEFAULT_QUICK_FAQS,
    });
    expect(validSettings.cooldownMinutes).toBe(45);
  });

  it('opens a conversation with product context and returns resolved context snapshot', async () => {
    const f = createFixture();

    const res = await f.service.openConversation('1', {
      targetUserId: sellerUuid,
      roleHint: 'BUYER',
      contextType: 'PRODUCT',
      contextId: productUuid,
    });

    expect(res.created).toBe(true);
    expect(res.conversation.conversationId).toBe(convUuid);
    expect(res.activeContext).toMatchObject({
      type: 'PRODUCT',
      title: 'MacBook Pro 14 M3 Pro Chính Hãng',
      price: 45990000,
    });
  });

  it('sends a Buyer message, records Bell notification, and triggers Seller Auto-Reply when Seller is offline', async () => {
    const f = createFixture();
    vi.mocked(f.realtimePublisher.isUserOnline).mockReturnValue(false);

    const res = await f.service.sendMessage('1', convUuid, {
      messageType: 'TEXT',
      content: 'Shop ơi mẫu MacBook này còn bản 1TB không ạ?',
    });

    expect(res.message.content).toBe('Shop ơi mẫu MacBook này còn bản 1TB không ạ?');
    expect(res.message.isAutoReply).toBe(false);

    // Auto-reply should have been generated because Seller is offline and autoReplyEnabled=true
    expect(res.autoReplyMessage).not.toBeNull();
    expect(res.autoReplyMessage?.isAutoReply).toBe(true);
    expect(res.autoReplyMessage?.messageType).toBe('AUTO_REPLY');

    // Bell notification should be recorded once for the Seller
    expect(f.repo.recordBellNotificationIfNeeded).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientUserId: '2',
        conversationInternalId: '10',
      }),
    );

    // Realtime publisher should have been called twice (1 buyer message + 1 seller auto-reply)
    expect(f.realtimePublisher.publishMessageCreated).toHaveBeenCalledTimes(2);
  });

  it('answers Buyer Quick FAQ chip clicks immediately with the Seller configured FAQ answer', async () => {
    const f = createFixture();

    const res = await f.service.sendMessage('1', convUuid, {
      faqId: 'faq-stock',
    });

    expect(res.message.content).toBe(DEFAULT_QUICK_FAQS[0]!.question);
    expect(res.autoReplyMessage).not.toBeNull();
    expect(res.autoReplyMessage?.content).toBe(DEFAULT_QUICK_FAQS[0]!.answer);
    expect(res.autoReplyMessage?.isAutoReply).toBe(true);
  });

  it('marks conversation read and broadcasts read receipt to both participants', async () => {
    const f = createFixture();
    const res = await f.service.markRead('1', convUuid);

    expect(res.updatedCount).toBe(2);
    expect(f.realtimePublisher.publishConversationRead).toHaveBeenCalledWith(
      expect.objectContaining({
        conversationUuid: convUuid,
        readerUserId: '1',
        peerUserId: '2',
      }),
    );
  });
});
