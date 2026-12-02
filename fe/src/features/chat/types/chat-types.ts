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

export interface UnreadCountSummary {
  totalUnread: number;
  buyerUnread: number;
  sellerUnread: number;
  unreadConversations: number;
}

export interface OpenConversationPayload {
  targetUserId?: string;
  roleHint?: 'BUYER' | 'SELLER';
  contextType?: ChatContextType;
  contextId?: string;
  initialMessage?: string;
}

export interface SendMessagePayload {
  messageType?: Exclude<ChatMessageType, 'AUTO_REPLY'>;
  content?: string | null;
  attachmentUrl?: string | null;
  contextType?: ChatContextType | null;
  contextId?: string | null;
  faqId?: string | null;
}

export interface UpdateSellerChatSettingsPayload {
  autoReplyEnabled: boolean;
  autoReplyMode: AutoReplyMode;
  workStartTime: string;
  workEndTime: string;
  selectedTemplateCode: AutoReplyTemplateCode;
  autoReplyMessage: string;
  cooldownMinutes: number;
  quickFaqs: QuickFaqItem[];
}
