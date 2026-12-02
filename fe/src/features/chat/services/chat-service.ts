import { ApiError, getAccessToken, request } from '../../../api/client';
import type {
  ChatContextSnapshot,
  ChatContextType,
  ChatConversationSummary,
  ChatMessageDto,
  OpenConversationPayload,
  QuickFaqItem,
  SellerChatSettingsDto,
  SendMessagePayload,
  UnreadCountSummary,
  UpdateSellerChatSettingsPayload,
} from '../types/chat-types';

interface ApiEnvelope<T> {
  statusCode: number;
  message: string;
  data: T;
  timestamp: string;
  traceId?: string;
}

export const chatService = {
  async listConversations(
    params: { q?: string; filter?: 'ALL' | 'UNREAD'; roleHint?: 'BUYER' | 'SELLER' } = {},
    signal?: AbortSignal,
  ): Promise<ChatConversationSummary[]> {
    const searchParams = new URLSearchParams();
    if (params.q?.trim()) searchParams.set('q', params.q.trim());
    if (params.filter) searchParams.set('filter', params.filter);
    if (params.roleHint) searchParams.set('roleHint', params.roleHint);
    const qs = searchParams.toString();
    const res = await request<ApiEnvelope<{ items: ChatConversationSummary[] }>>(
      `/chat/conversations${qs ? `?${qs}` : ''}`,
      { method: 'GET', signal },
      true,
    );
    return res.data.items;
  },

  async openConversation(payload: OpenConversationPayload): Promise<{
    conversation: ChatConversationSummary;
    created: boolean;
    activeContext: ChatContextSnapshot | null;
    initialMessages: ChatMessageDto[];
  }> {
    const res = await request<
      ApiEnvelope<{
        conversation: ChatConversationSummary;
        created: boolean;
        activeContext: ChatContextSnapshot | null;
        initialMessages: ChatMessageDto[];
      }>
    >(
      '/chat/conversations',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      true,
    );
    return res.data;
  },

  async listMessages(
    conversationId: string,
    params: { limit?: number; before?: string } = {},
    signal?: AbortSignal,
  ): Promise<{
    conversation: ChatConversationSummary;
    items: ChatMessageDto[];
    nextCursor: string | null;
  }> {
    const searchParams = new URLSearchParams();
    if (params.limit) searchParams.set('limit', String(params.limit));
    if (params.before) searchParams.set('before', params.before);
    const qs = searchParams.toString();
    const res = await request<
      ApiEnvelope<{
        conversation: ChatConversationSummary;
        items: ChatMessageDto[];
        nextCursor: string | null;
      }>
    >(
      `/chat/conversations/${encodeURIComponent(conversationId)}/messages${qs ? `?${qs}` : ''}`,
      { method: 'GET', signal },
      true,
    );
    return res.data;
  },

  async sendMessage(
    conversationId: string,
    payload: SendMessagePayload,
  ): Promise<{
    message: ChatMessageDto;
    autoReplyMessage: ChatMessageDto | null;
    conversation: ChatConversationSummary;
  }> {
    const res = await request<
      ApiEnvelope<{
        message: ChatMessageDto;
        autoReplyMessage: ChatMessageDto | null;
        conversation: ChatConversationSummary;
      }>
    >(
      `/chat/conversations/${encodeURIComponent(conversationId)}/messages`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      true,
    );
    return res.data;
  },

  async markRead(conversationId: string): Promise<{
    updatedCount: number;
    readAt: string;
    conversation: ChatConversationSummary;
    unread: UnreadCountSummary;
  }> {
    const res = await request<
      ApiEnvelope<{
        updatedCount: number;
        readAt: string;
        conversation: ChatConversationSummary;
        unread: UnreadCountSummary;
      }>
    >(
      `/chat/conversations/${encodeURIComponent(conversationId)}/read`,
      {
        method: 'PATCH',
        body: '{}',
      },
      true,
    );
    return res.data;
  },

  async getUnreadCount(signal?: AbortSignal): Promise<UnreadCountSummary> {
    const res = await request<ApiEnvelope<UnreadCountSummary>>(
      '/chat/unread-count',
      { method: 'GET', signal },
      true,
    );
    return res.data;
  },

  async resolveContextPreview(
    contextType: ChatContextType,
    contextId: string,
    signal?: AbortSignal,
  ): Promise<ChatContextSnapshot | null> {
    const qs = new URLSearchParams({ contextType, contextId }).toString();
    const res = await request<ApiEnvelope<{ snapshot: ChatContextSnapshot | null }>>(
      `/chat/context-preview?${qs}`,
      { method: 'GET', signal },
      true,
    );
    return res.data.snapshot;
  },

  async getPublicSellerFaqs(
    sellerId: string,
    signal?: AbortSignal,
  ): Promise<{ sellerId: string; sellerName: string; quickFaqs: QuickFaqItem[] }> {
    const res = await request<
      ApiEnvelope<{ sellerId: string; sellerName: string; quickFaqs: QuickFaqItem[] }>
    >(`/chat/sellers/${encodeURIComponent(sellerId)}/faqs`, { method: 'GET', signal }, true);
    return res.data;
  },

  async getSellerSettings(signal?: AbortSignal): Promise<SellerChatSettingsDto> {
    const res = await request<ApiEnvelope<SellerChatSettingsDto>>(
      '/seller/chat/settings',
      { method: 'GET', signal },
      true,
    );
    return res.data;
  },

  async updateSellerSettings(
    payload: UpdateSellerChatSettingsPayload,
  ): Promise<SellerChatSettingsDto> {
    const res = await request<ApiEnvelope<SellerChatSettingsDto>>(
      '/seller/chat/settings',
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      true,
    );
    return res.data;
  },

  async uploadImage(file: File): Promise<string> {
    const token = getAccessToken();
    const buffer = await file.arrayBuffer();
    const response = await fetch('/api/v1/chat/images', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': file.type || 'image/jpeg',
        'X-Nexus-Request': '1',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: buffer,
    });
    const body = (await response.json().catch(() => null)) as ApiEnvelope<{ imageUrl: string }> | null;
    if (!response.ok || !body?.data?.imageUrl) {
      throw new ApiError(
        response.status,
        'IMAGE_UPLOAD_FAILED',
        body?.message ?? 'Không thể tải ảnh đính kèm lên.',
      );
    }
    return body.data.imageUrl;
  },
};
