export type ChatMessageType =
  | 'TEXT'
  | 'IMAGE'
  | 'PRODUCT_CARD'
  | 'ORDER_CARD'
  | 'AUCTION_CARD'
  | 'AUTO_REPLY';

export type ChatContextType = 'PRODUCT' | 'ORDER' | 'AUCTION';

export type AutoReplyMode = 'OFFLINE_ONLY' | 'OUTSIDE_HOURS' | 'ALWAYS_FIRST';

export type AutoReplyTemplateCode =
  | 'AWAY_DEFAULT'
  | 'BUSY_PACKING'
  | 'AFTER_HOURS'
  | 'QUALITY_GUARANTEE'
  | 'CUSTOM';

export interface QuickFaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface AutoReplyTemplate {
  code: AutoReplyTemplateCode;
  label: string;
  description: string;
  defaultMessage: string;
}

export interface ChatContextSnapshot {
  type: ChatContextType;
  entityId: string;
  code?: string | null;
  title: string;
  subtitle?: string | null;
  price?: number | null;
  status?: string | null;
  thumbnailUrl?: string | null;
  targetUrl?: string | null;
}

export interface ChatParticipantSummary {
  userId: string;
  uuid: string;
  username: string;
  fullName: string;
  trustLevel: string | null;
  reputationScore: number | null;
  isOnline: boolean;
}

export interface ChatConversationSummary {
  conversationId: string;
  internalId: string;
  buyerId: string;
  sellerId: string;
  viewerRole: 'BUYER' | 'SELLER';
  peer: ChatParticipantSummary;
  lastMessagePreview: string | null;
  lastMessageType: ChatMessageType | null;
  lastMessageSenderId: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
  buyerUnreadCount: number;
  sellerUnreadCount: number;
  buyerLastReadAt: string | null;
  sellerLastReadAt: string | null;
  lastAutoReplyAt: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessageDto {
  messageId: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  messageType: ChatMessageType;
  content: string | null;
  attachmentUrl: string | null;
  contextType: ChatContextType | null;
  contextSnapshot: ChatContextSnapshot | null;
  isAutoReply: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface SellerChatSettingsDto {
  sellerId: string;
  autoReplyEnabled: boolean;
  autoReplyMode: AutoReplyMode;
  workStartTime: string;
  workEndTime: string;
  selectedTemplateCode: AutoReplyTemplateCode;
  autoReplyMessage: string;
  cooldownMinutes: number;
  quickFaqs: QuickFaqItem[];
  updatedAt: string;
  templates: AutoReplyTemplate[];
}

export interface OpenConversationInput {
  targetUserId?: string;
  roleHint?: 'BUYER' | 'SELLER';
  contextType?: ChatContextType;
  contextId?: string;
  initialMessage?: string;
}

export interface SendMessageInput {
  messageType?: Exclude<ChatMessageType, 'AUTO_REPLY'>;
  content?: string | null;
  attachmentUrl?: string | null;
  contextType?: ChatContextType | null;
  contextId?: string | null;
  faqId?: string | null;
}

export interface ListConversationsQuery {
  q: string;
  filter: 'ALL' | 'UNREAD';
  roleHint?: 'BUYER' | 'SELLER';
}

export interface ListMessagesQuery {
  limit: number;
  before?: string;
}

export interface UnreadCountSummary {
  totalUnread: number;
  buyerUnread: number;
  sellerUnread: number;
  unreadConversations: number;
}

export interface UpdateSellerChatSettingsInput {
  autoReplyEnabled: boolean;
  autoReplyMode: AutoReplyMode;
  workStartTime: string;
  workEndTime: string;
  selectedTemplateCode: AutoReplyTemplateCode;
  autoReplyMessage: string;
  cooldownMinutes: number;
  quickFaqs: QuickFaqItem[];
}

export interface ChatPresenceTracker {
  isUserOnline(userId: string): boolean;
}

export interface ChatRealtimePublisher extends ChatPresenceTracker {
  publishMessageCreated(params: {
    conversation: ChatConversationSummary;
    buyerConversation: ChatConversationSummary;
    sellerConversation: ChatConversationSummary;
    message: ChatMessageDto;
    buyerUnread: UnreadCountSummary;
    sellerUnread: UnreadCountSummary;
  }): void;
  publishConversationRead(params: {
    conversationUuid: string;
    readerUserId: string;
    peerUserId: string;
    readAt: string;
    readerUnread: UnreadCountSummary;
  }): void;
}

export interface ChatRepository {
  listConversations(userId: string, query: ListConversationsQuery): Promise<ChatConversationSummary[]>;
  getConversationByUuid(userId: string, conversationUuid: string): Promise<ChatConversationSummary | null>;
  openOrCreateConversation(params: {
    initiatorUserId: string;
    targetUserId?: string;
    roleHint?: 'BUYER' | 'SELLER';
    contextType?: ChatContextType;
    contextId?: string;
  }): Promise<{ conversation: ChatConversationSummary; created: boolean }>;
  listMessages(
    userId: string,
    conversationUuid: string,
    query: ListMessagesQuery,
  ): Promise<{ conversation: ChatConversationSummary; items: ChatMessageDto[]; nextCursor: string | null }>;
  resolveContextSnapshot(
    contextType: ChatContextType,
    contextId: string,
  ): Promise<{ entityId: string; snapshot: ChatContextSnapshot } | null>;
  createMessage(params: {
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
  }): Promise<ChatMessageDto>;
  markConversationRead(
    userId: string,
    conversationUuid: string,
  ): Promise<{
    updatedCount: number;
    readAt: string;
    conversation: ChatConversationSummary;
  } | null>;
  getUnreadSummary(userId: string): Promise<UnreadCountSummary>;
  getSellerSettings(sellerId: string): Promise<SellerChatSettingsDto>;
  saveSellerSettings(
    sellerId: string,
    input: UpdateSellerChatSettingsInput,
  ): Promise<SellerChatSettingsDto>;
  getPublicSellerFaqs(sellerUserOrUuid: string): Promise<{
    sellerId: string;
    sellerName: string;
    quickFaqs: QuickFaqItem[];
  } | null>;
  recordBellNotificationIfNeeded(params: {
    recipientUserId: string;
    senderName: string;
    preview: string;
    conversationInternalId: string;
    cooldownMinutes?: number;
  }): Promise<boolean>;
}
