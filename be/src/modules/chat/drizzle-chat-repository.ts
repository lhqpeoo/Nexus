import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { Pool, PoolClient } from 'pg';
import { createOrm, type OrmDatabase } from '../../db/orm.js';
import {
  chatConversations,
  chatMessages,
  notifications,
  sellerChatSettings,
} from '../../db/schema.js';
import {
  AUTO_REPLY_TEMPLATES,
  DEFAULT_QUICK_FAQS,
  resolveTemplateMessage,
} from './chat-templates.js';
import { PgChatRepository } from './chat-repository.js';
import type {
  AutoReplyMode,
  AutoReplyTemplateCode,
  ChatContextSnapshot,
  ChatContextType,
  ChatConversationSummary,
  ChatMessageDto,
  ChatMessageType,
  ChatRepository,
  ListConversationsQuery,
  ListMessagesQuery,
  QuickFaqItem,
  SellerChatSettingsDto,
  UnreadCountSummary,
  UpdateSellerChatSettingsInput,
} from './chat-types.js';

type Db = Pool | PoolClient;

const BIGINT_REGEX = /^\d+$/;

function toIsoOrNull(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  const str = String(val).trim();
  const hasTz = /[+-]\d{2}(:?\d{2})?$|Z$/i.test(str);
  const date = new Date(hasTz ? str : `${str.replace(' ', 'T')}Z`);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function toIso(val: Date | string | null | undefined): string {
  return toIsoOrNull(val) ?? new Date().toISOString();
}

function parseQuickFaqs(raw: unknown): QuickFaqItem[] {
  if (!raw) return DEFAULT_QUICK_FAQS;
  const parsed =
    typeof raw === 'string'
      ? (() => {
          try {
            return JSON.parse(raw);
          } catch {
            return null;
          }
        })()
      : raw;
  if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_QUICK_FAQS;
  const valid = parsed
    .filter(
      (item): item is { id?: unknown; question?: unknown; answer?: unknown } =>
        Boolean(item && typeof item === 'object'),
    )
    .map((item, idx) => ({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `faq-${idx + 1}`,
      question: typeof item.question === 'string' ? item.question.trim() : '',
      answer: typeof item.answer === 'string' ? item.answer.trim() : '',
    }))
    .filter((item) => item.question.length > 0 && item.answer.length > 0);
  return valid.length > 0 ? valid : DEFAULT_QUICK_FAQS;
}

export class DrizzleChatRepository implements ChatRepository {
  private readonly orm: OrmDatabase;
  private readonly pgFallback: PgChatRepository;

  constructor(private readonly db: Db) {
    this.orm = createOrm(db);
    this.pgFallback = new PgChatRepository(db);
  }

  async listConversations(
    userId: string,
    query: ListConversationsQuery,
  ): Promise<ChatConversationSummary[]> {
    return this.pgFallback.listConversations(userId, query);
  }

  async getConversationByUuid(
    userId: string,
    conversationUuid: string,
  ): Promise<ChatConversationSummary | null> {
    return this.pgFallback.getConversationByUuid(userId, conversationUuid);
  }

  async openOrCreateConversation(params: {
    initiatorUserId: string;
    targetUserId?: string;
    roleHint?: 'BUYER' | 'SELLER';
    contextType?: ChatContextType;
    contextId?: string;
  }): Promise<{ conversation: ChatConversationSummary; created: boolean }> {
    return this.pgFallback.openOrCreateConversation(params);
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
    return this.pgFallback.listMessages(userId, conversationUuid, query);
  }

  async resolveContextSnapshot(
    contextType: ChatContextType,
    contextId: string,
  ): Promise<{ entityId: string; snapshot: ChatContextSnapshot } | null> {
    return this.pgFallback.resolveContextSnapshot(contextType, contextId);
  }

  async createMessage(params: {
    conversationInternalId: string;
    conversationUuid: string;
    senderId: string;
    recipientId: string;
    senderIsBuyer: boolean;
    messageType: ChatMessageType;
    content: string | null;
    attachmentUrl: string | null;
    contextType: ChatContextType | null;
    contextEntityId: string | null;
    contextSnapshot: ChatContextSnapshot | null;
    isAutoReply: boolean;
    updateAutoReplyTimestamp?: boolean;
  }): Promise<ChatMessageDto> {
    await this.pgFallback.ensureSchema();
    const preview = (() => {
      if (params.content && params.content.trim().length > 0) {
        return params.content.trim().slice(0, 240);
      }
      if (params.messageType === 'IMAGE') return '[Hình ảnh]';
      if (params.messageType === 'PRODUCT_CARD') {
        return `[Sản phẩm] ${params.contextSnapshot?.title ?? ''}`.trim().slice(0, 240);
      }
      if (params.messageType === 'ORDER_CARD') {
        return `[Đơn hàng #${params.contextSnapshot?.code ?? ''}]`.trim().slice(0, 240);
      }
      if (params.messageType === 'AUCTION_CARD') {
        return `[Đấu giá #${params.contextSnapshot?.code ?? ''}]`.trim().slice(0, 240);
      }
      return 'Tin nhắn mới';
    })();

    try {
      const insertedRows = await this.orm
        .insert(chatMessages)
        .values({
          conversationId: params.conversationInternalId,
          senderId: params.senderId,
          messageType: params.messageType,
          content: params.content,
          attachmentUrl: params.attachmentUrl,
          contextType: params.contextType,
          contextEntityId:
            params.contextEntityId && BIGINT_REGEX.test(params.contextEntityId)
              ? params.contextEntityId
              : null,
          contextSnapshot: params.contextSnapshot ?? null,
          isAutoReply: params.isAutoReply,
        })
        .returning({
          internalMessageId: chatMessages.messageId,
          messageId: sql<string>`${chatMessages.uuid}::text`,
          senderName: sql<string>`(SELECT full_name FROM public.users WHERE user_id = ${params.senderId}::bigint)`,
          createdAt: chatMessages.createdAt,
        });

      const inserted = insertedRows[0]!;

      await this.orm
        .update(chatConversations)
        .set({
          lastMessageId: inserted.internalMessageId,
          lastMessagePreview: preview,
          lastMessageType: params.messageType,
          lastMessageSenderId: params.senderId,
          lastMessageAt: sql`CURRENT_TIMESTAMP`,
          buyerUnreadCount: params.senderIsBuyer
            ? chatConversations.buyerUnreadCount
            : sql`${chatConversations.buyerUnreadCount} + 1`,
          sellerUnreadCount: params.senderIsBuyer
            ? sql`${chatConversations.sellerUnreadCount} + 1`
            : chatConversations.sellerUnreadCount,
          ...(params.updateAutoReplyTimestamp
            ? { lastAutoReplyAt: sql`CURRENT_TIMESTAMP` }
            : {}),
          updatedAt: sql`CURRENT_TIMESTAMP`,
        })
        .where(eq(chatConversations.conversationId, params.conversationInternalId));

      return {
        messageId: inserted.messageId,
        conversationId: params.conversationUuid,
        senderId: String(params.senderId),
        senderName: inserted.senderName ?? 'Người dùng',
        messageType: params.messageType,
        content: params.content,
        attachmentUrl: params.attachmentUrl,
        contextType: params.contextType,
        contextSnapshot: params.contextSnapshot,
        isAutoReply: params.isAutoReply,
        readAt: null,
        createdAt: toIso(inserted.createdAt),
      };
    } catch {
      return this.pgFallback.createMessage(params);
    }
  }

  async markConversationRead(
    userId: string,
    conversationUuid: string,
  ): Promise<{
    updatedCount: number;
    readAt: string;
    conversation: ChatConversationSummary;
  } | null> {
    return this.pgFallback.markConversationRead(userId, conversationUuid);
  }

  async getUnreadSummary(userId: string): Promise<UnreadCountSummary> {
    await this.pgFallback.ensureSchema();
    try {
      const rows = await this.orm
        .select({
          buyerUnread: sql<number>`COALESCE(SUM(CASE WHEN ${chatConversations.buyerId} = ${userId}::bigint THEN ${chatConversations.buyerUnreadCount} ELSE 0 END), 0)::int`,
          sellerUnread: sql<number>`COALESCE(SUM(CASE WHEN ${chatConversations.sellerId} = ${userId}::bigint THEN ${chatConversations.sellerUnreadCount} ELSE 0 END), 0)::int`,
          unreadConversations: sql<number>`COUNT(*) FILTER (WHERE (${chatConversations.buyerId} = ${userId}::bigint AND ${chatConversations.buyerUnreadCount} > 0) OR (${chatConversations.sellerId} = ${userId}::bigint AND ${chatConversations.sellerUnreadCount} > 0))::int`,
        })
        .from(chatConversations)
        .where(
          and(
            eq(chatConversations.status, 'ACTIVE'),
            sql`(${chatConversations.buyerId} = ${userId}::bigint OR ${chatConversations.sellerId} = ${userId}::bigint)`,
          ),
        );

      const buyerUnread = Number(rows[0]?.buyerUnread ?? 0);
      const sellerUnread = Number(rows[0]?.sellerUnread ?? 0);
      return {
        totalUnread: buyerUnread + sellerUnread,
        buyerUnread,
        sellerUnread,
        unreadConversations: Number(rows[0]?.unreadConversations ?? 0),
      };
    } catch {
      return this.pgFallback.getUnreadSummary(userId);
    }
  }

  async getSellerSettings(sellerId: string): Promise<SellerChatSettingsDto> {
    await this.pgFallback.ensureSchema();
    try {
      const rows = await this.orm
        .select({
          sellerId: sellerChatSettings.sellerId,
          autoReplyEnabled: sellerChatSettings.autoReplyEnabled,
          autoReplyMode: sellerChatSettings.autoReplyMode,
          workStartTime: sellerChatSettings.workStartTime,
          workEndTime: sellerChatSettings.workEndTime,
          selectedTemplateCode: sellerChatSettings.selectedTemplateCode,
          autoReplyMessage: sellerChatSettings.autoReplyMessage,
          cooldownMinutes: sellerChatSettings.cooldownMinutes,
          quickFaqs: sellerChatSettings.quickFaqs,
          updatedAt: sellerChatSettings.updatedAt,
        })
        .from(sellerChatSettings)
        .where(eq(sellerChatSettings.sellerId, sellerId))
        .limit(1);

      if (!rows[0]) {
        return {
          sellerId: String(sellerId),
          autoReplyEnabled: false,
          autoReplyMode: 'OFFLINE_ONLY',
          workStartTime: '08:00',
          workEndTime: '22:00',
          selectedTemplateCode: 'AWAY_DEFAULT',
          autoReplyMessage: resolveTemplateMessage('AWAY_DEFAULT'),
          cooldownMinutes: 60,
          quickFaqs: DEFAULT_QUICK_FAQS,
          updatedAt: new Date().toISOString(),
          templates: AUTO_REPLY_TEMPLATES,
        };
      }

      const r = rows[0];
      const templateCode = r.selectedTemplateCode as AutoReplyTemplateCode;
      return {
        sellerId: String(r.sellerId),
        autoReplyEnabled: Boolean(r.autoReplyEnabled),
        autoReplyMode: r.autoReplyMode as AutoReplyMode,
        workStartTime: r.workStartTime,
        workEndTime: r.workEndTime,
        selectedTemplateCode: templateCode,
        autoReplyMessage: resolveTemplateMessage(templateCode, r.autoReplyMessage),
        cooldownMinutes: Number(r.cooldownMinutes ?? 60),
        quickFaqs: parseQuickFaqs(r.quickFaqs),
        updatedAt: toIso(r.updatedAt),
        templates: AUTO_REPLY_TEMPLATES,
      };
    } catch {
      return this.pgFallback.getSellerSettings(sellerId);
    }
  }

  async saveSellerSettings(
    sellerId: string,
    input: UpdateSellerChatSettingsInput,
  ): Promise<SellerChatSettingsDto> {
    await this.pgFallback.ensureSchema();
    const resolvedMessage = resolveTemplateMessage(
      input.selectedTemplateCode,
      input.autoReplyMessage,
    );

    try {
      await this.orm
        .insert(sellerChatSettings)
        .values({
          sellerId,
          autoReplyEnabled: input.autoReplyEnabled,
          autoReplyMode: input.autoReplyMode,
          workStartTime: input.workStartTime,
          workEndTime: input.workEndTime,
          selectedTemplateCode: input.selectedTemplateCode,
          autoReplyMessage: resolvedMessage,
          cooldownMinutes: input.cooldownMinutes,
          quickFaqs: input.quickFaqs,
        })
        .onConflictDoUpdate({
          target: sellerChatSettings.sellerId,
          set: {
            autoReplyEnabled: input.autoReplyEnabled,
            autoReplyMode: input.autoReplyMode,
            workStartTime: input.workStartTime,
            workEndTime: input.workEndTime,
            selectedTemplateCode: input.selectedTemplateCode,
            autoReplyMessage: resolvedMessage,
            cooldownMinutes: input.cooldownMinutes,
            quickFaqs: input.quickFaqs,
            updatedAt: sql`CURRENT_TIMESTAMP`,
          },
        });

      return await this.getSellerSettings(sellerId);
    } catch {
      return this.pgFallback.saveSellerSettings(sellerId, input);
    }
  }

  async getPublicSellerFaqs(sellerUserOrUuid: string): Promise<{
    sellerId: string;
    sellerName: string;
    quickFaqs: QuickFaqItem[];
  } | null> {
    return this.pgFallback.getPublicSellerFaqs(sellerUserOrUuid);
  }

  async recordBellNotificationIfNeeded(params: {
    recipientUserId: string;
    senderName: string;
    preview: string;
    conversationInternalId: string;
    cooldownMinutes?: number;
  }): Promise<boolean> {
    try {
      const cooldownMin = Math.max(1, params.cooldownMinutes ?? 10);

      const recent = await this.orm
        .select({
          count: sql<number>`count(*)::int`,
        })
        .from(notifications)
        .where(
          and(
            eq(notifications.userId, params.recipientUserId),
            eq(notifications.notificationType, 'ChatMessageReceived'),
            eq(notifications.relatedEntityId, params.conversationInternalId),
            sql`${notifications.createdAt} >= (CURRENT_TIMESTAMP - (${cooldownMin}::int * INTERVAL '1 minute'))`,
          ),
        );

      if ((recent[0]?.count ?? 0) > 0) {
        return false;
      }

      await this.orm.insert(notifications).values({
        userId: params.recipientUserId,
        notificationType: 'ChatMessageReceived',
        channel: 'IN_APP',
        title: `Bạn có tin nhắn mới từ ${params.senderName}`,
        content: params.preview.slice(0, 220),
        status: 'SENT',
        mandatory: false,
        relatedEntityType: 'CHAT_CONVERSATION',
        relatedEntityId: params.conversationInternalId,
        sentAt: new Date(),
      });

      return true;
    } catch {
      return false;
    }
  }
}
