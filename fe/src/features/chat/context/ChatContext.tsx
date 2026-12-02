import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { toast } from 'sonner';
import { getAccessToken } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { useRoutePath } from '../../../components/ui/RouterShim';
import { chatService } from '../services/chat-service';
import type {
  ChatContextSnapshot,
  ChatConversationSummary,
  ChatMessageDto,
  OpenConversationPayload,
  QuickFaqItem,
  SendMessagePayload,
  UnreadCountSummary,
} from '../types/chat-types';

export interface ChatContextValue {
  canUseBuyerAi: boolean;
  isOpen: boolean;
  isExpanded: boolean;
  activeTab: 'CHAT' | 'AUTO_REPLY_SETTINGS' | 'AI_ASSISTANT';
  conversations: ChatConversationSummary[];
  loadingConversations: boolean;
  activeConversationId: string | null;
  activeConversation: ChatConversationSummary | null;
  activeContext: ChatContextSnapshot | null;
  messages: ChatMessageDto[];
  loadingMessages: boolean;
  sendingMessage: boolean;
  unreadSummary: UnreadCountSummary;
  wsConnected: boolean;
  peerTyping: Record<string, boolean>;
  sellerFaqs: QuickFaqItem[];
  searchQuery: string;
  filterMode: 'ALL' | 'UNREAD';
  setSearchQuery: (q: string) => void;
  setFilterMode: (filter: 'ALL' | 'UNREAD') => void;
  setIsExpanded: (expanded: boolean | ((prev: boolean) => boolean)) => void;
  setActiveTab: (tab: 'CHAT' | 'AUTO_REPLY_SETTINGS' | 'AI_ASSISTANT') => void;
  setActiveContext: (ctx: ChatContextSnapshot | null) => void;
  openChat: (conversationId?: string) => void;
  closeChat: () => void;
  toggleChat: () => void;
  openAutoReplySettings: () => void;
  selectConversation: (conversationId: string) => Promise<void>;
  openChatWithContext: (payload: OpenConversationPayload) => Promise<void>;
  sendMessage: (payload: SendMessagePayload) => Promise<void>;
  sendTypingSignal: (isTyping: boolean) => void;
  refreshConversations: () => Promise<void>;
}

const DEFAULT_UNREAD: UnreadCountSummary = {
  totalUnread: 0,
  buyerUnread: 0,
  sellerUnread: 0,
  unreadConversations: 0,
};

const ChatContext = createContext<ChatContextValue | null>(null);

function formatMessagePreviewForToast(message: ChatMessageDto): string {
  if (message.content && message.content.trim().length > 0) {
    return message.content.trim();
  }
  if (message.messageType === 'IMAGE') return '📷 Đã gửi một hình ảnh đính kèm';
  if (message.messageType === 'PRODUCT_CARD') {
    return `🛍️ Đã gửi sản phẩm: ${message.contextSnapshot?.title ?? ''}`;
  }
  if (message.messageType === 'ORDER_CARD') {
    return `📦 Đã gửi đơn hàng #${message.contextSnapshot?.code ?? ''}`;
  }
  if (message.messageType === 'AUCTION_CARD') {
    return `🔨 Đã gửi phiên đấu giá #${message.contextSnapshot?.code ?? ''}`;
  }
  return 'Bạn có tin nhắn mới';
}

export function ChatProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const portalPath = useRoutePath().split('?')[0];
  const canUseBuyerAi = Boolean(session?.user.roles.includes('BUYER')) && !/^\/(seller|admin|support)(\/|$)/.test(portalPath);
  const userId = session?.user?.id ?? null;

  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<'CHAT' | 'AUTO_REPLY_SETTINGS' | 'AI_ASSISTANT'>('CHAT');
  const [conversations, setConversations] = useState<ChatConversationSummary[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeContext, setActiveContext] = useState<ChatContextSnapshot | null>(null);
  const [messages, setMessages] = useState<ChatMessageDto[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [unreadSummary, setUnreadSummary] = useState<UnreadCountSummary>(DEFAULT_UNREAD);
  const [wsConnected, setWsConnected] = useState(false);
  const [peerTyping, setPeerTyping] = useState<Record<string, boolean>>({});
  const [sellerFaqs, setSellerFaqs] = useState<QuickFaqItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'UNREAD'>('ALL');

  const isOpenRef = useRef(isOpen);
  const activeConvIdRef = useRef(activeConversationId);
  const activeTabRef = useRef(activeTab);
  const wsRef = useRef<WebSocket | null>(null);
  const typingTimeoutsRef = useRef<Record<string, number>>({});
  const originalDocTitleRef = useRef<string>(
    typeof document !== 'undefined' ? document.title || 'NEXUS Marketplace & Auction' : 'NEXUS',
  );

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    activeConvIdRef.current = activeConversationId;
  }, [activeConversationId]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  // Layer 4: Browser tab title alert when unread messages exist
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (unreadSummary.totalUnread > 0) {
      document.title = `(${unreadSummary.totalUnread}) Tin nhắn mới · NEXUS`;
    } else {
      document.title = originalDocTitleRef.current;
    }
  }, [unreadSummary.totalUnread]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.conversationId === activeConversationId) ?? null,
    [conversations, activeConversationId],
  );

  const refreshConversations = useCallback(async () => {
    if (!userId) return;
    setLoadingConversations(true);
    try {
      const [convList, unread] = await Promise.all([
        chatService.listConversations({ q: searchQuery, filter: filterMode }),
        chatService.getUnreadCount(),
      ]);
      setConversations(convList);
      setUnreadSummary(unread);
      if (!activeConvIdRef.current && convList.length > 0) {
        setActiveConversationId(convList[0]!.conversationId);
      }
    } catch {
      // Ignore silent background errors
    } finally {
      setLoadingConversations(false);
    }
  }, [userId, searchQuery, filterMode]);

  // Initial load when user logs in
  useEffect(() => {
    if (!userId) {
      setIsOpen(false);
      setConversations([]);
      setActiveConversationId(null);
      setActiveContext(null);
      setMessages([]);
      setUnreadSummary(DEFAULT_UNREAD);
      return;
    }
    void refreshConversations();
  }, [userId, refreshConversations]);

  // Load messages & mark read when activeConversationId changes
  const selectConversation = useCallback(
    async (conversationId: string) => {
      if (!userId) return;
      setActiveConversationId(conversationId);
      setActiveTab('CHAT');
      setLoadingMessages(true);
      try {
        const res = await chatService.listMessages(conversationId, { limit: 60 });
        setMessages(res.items);
        setConversations((prev) => {
          const exists = prev.some((c) => c.conversationId === conversationId);
          if (!exists) return [res.conversation, ...prev];
          return prev.map((c) =>
            c.conversationId === conversationId ? res.conversation : c,
          );
        });

        // If buyer is chatting with seller, load seller's Quick FAQs
        if (res.conversation.viewerRole === 'BUYER') {
          void chatService
            .getPublicSellerFaqs(res.conversation.sellerId)
            .then((faqRes) => setSellerFaqs(faqRes.quickFaqs))
            .catch(() => setSellerFaqs([]));
        } else {
          setSellerFaqs([]);
        }

        if (res.conversation.unreadCount > 0) {
          const readRes = await chatService.markRead(conversationId);
          setUnreadSummary(readRes.unread);
          setConversations((prev) =>
            prev.map((c) =>
              c.conversationId === conversationId ? readRes.conversation : c,
            ),
          );
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Không thể tải nội dung hội thoại.');
      } finally {
        setLoadingMessages(false);
      }
    },
    [userId],
  );

  // Trigger message fetch when user opens the widget and has an activeConversationId
  useEffect(() => {
    if (isOpen && activeConversationId && activeTab === 'CHAT') {
      void selectConversation(activeConversationId);
    }
  }, [isOpen, activeConversationId, activeTab, selectConversation]);

  const openChat = useCallback(
    (conversationId?: string) => {
      setIsOpen(true);
      setActiveTab('CHAT');
      if (conversationId) {
        setActiveConversationId(conversationId);
      } else if (!activeConvIdRef.current && conversations.length > 0) {
        setActiveConversationId(conversations[0]!.conversationId);
      }
    },
    [conversations],
  );

  const closeChat = useCallback(() => {
    setIsOpen(false);
  }, []);

  const toggleChat = useCallback(() => {
    setIsOpen((prev) => !prev);
  }, []);

  const openAutoReplySettings = useCallback(() => {
    setIsOpen(true);
    setActiveTab('AUTO_REPLY_SETTINGS');
  }, []);

  const openChatWithContext = useCallback(
    async (payload: OpenConversationPayload) => {
      if (!userId) {
        toast.info('Vui lòng đăng nhập để nhắn tin trực tiếp với Gian hàng / Khách hàng.');
        return;
      }
      setIsOpen(true);
      setActiveTab('CHAT');
      try {
        const res = await chatService.openConversation(payload);
        if (res.activeContext) {
          setActiveContext(res.activeContext);
        }
        setConversations((prev) => {
          const filtered = prev.filter(
            (c) => c.conversationId !== res.conversation.conversationId,
          );
          return [res.conversation, ...filtered];
        });
        await selectConversation(res.conversation.conversationId);
      } catch (err) {
        toast.error(
          err instanceof Error
            ? err.message
            : 'Không thể khởi tạo cuộc trò chuyện lúc này.',
        );
      }
    },
    [userId, selectConversation],
  );

  const sendMessage = useCallback(
    async (payload: SendMessagePayload) => {
      const convId = activeConvIdRef.current;
      if (!userId || !convId) return;
      setSendingMessage(true);
      try {
        const res = await chatService.sendMessage(convId, payload);
        setMessages((prev) => {
          const next = [...prev];
          if (!next.some((m) => m.messageId === res.message.messageId)) {
            next.push(res.message);
          }
          if (
            res.autoReplyMessage &&
            !next.some((m) => m.messageId === res.autoReplyMessage!.messageId)
          ) {
            next.push(res.autoReplyMessage);
          }
          return next;
        });
        setConversations((prev) => {
          const filtered = prev.filter((c) => c.conversationId !== convId);
          return [res.conversation, ...filtered];
        });
        if (payload.contextType && payload.contextId) {
          setActiveContext(null);
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Không thể gửi tin nhắn.');
        throw err;
      } finally {
        setSendingMessage(false);
      }
    },
    [userId],
  );

  const sendTypingSignal = useCallback(
    (isTyping: boolean) => {
      const ws = wsRef.current;
      const conv = activeConversation;
      if (!ws || ws.readyState !== WebSocket.OPEN || !conv) return;
      ws.send(
        JSON.stringify({
          type: 'typing',
          conversationId: conv.conversationId,
          peerUserId: conv.peer.userId,
          isTyping,
        }),
      );
    },
    [activeConversation],
  );

  // Listen to custom event `nexus:open-chat` (e.g. from NotificationBell or external buttons)
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<OpenConversationPayload | undefined>).detail;
      if (detail && (detail.targetUserId || (detail.contextType && detail.contextId))) {
        void openChatWithContext(detail);
      } else {
        openChat();
      }
    };
    window.addEventListener('nexus:open-chat', handler);
    return () => window.removeEventListener('nexus:open-chat', handler);
  }, [openChat, openChatWithContext]);

  // Real-time WebSocket subscription (`/api/v1/chat/stream`)
  useEffect(() => {
    if (!userId) return;
    let disposed = false;
    let reconnectTimer: number | undefined;
    let reconnectAttempt = 0;

    const connect = () => {
      if (disposed) return;
      const token = getAccessToken();
      if (!token) return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/api/v1/chat/stream`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        reconnectAttempt = 0;
        setWsConnected(true);
        ws.send(
          JSON.stringify({
            type: 'subscribe',
            accessToken: token,
          }),
        );
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data)) as {
            type?: string;
            conversation?: ChatConversationSummary;
            message?: ChatMessageDto;
            unread?: UnreadCountSummary;
            conversationId?: string;
            readerUserId?: string;
            readAt?: string;
            userId?: string;
            isOnline?: boolean;
            senderId?: string;
            isTyping?: boolean;
          };

          if (data.type === 'chat.message.created' && data.conversation && data.message) {
            const incomingConv = data.conversation;
            const incomingMsg = data.message;

            if (data.unread) {
              setUnreadSummary(data.unread);
            }

            setConversations((prev) => {
              const filtered = prev.filter(
                (c) => c.conversationId !== incomingConv.conversationId,
              );
              return [incomingConv, ...filtered];
            });

            const isCurrentActiveConv =
              isOpenRef.current &&
              activeTabRef.current === 'CHAT' &&
              activeConvIdRef.current === incomingConv.conversationId;

            if (activeConvIdRef.current === incomingConv.conversationId) {
              setMessages((prev) => {
                if (prev.some((m) => m.messageId === incomingMsg.messageId)) return prev;
                return [...prev, incomingMsg];
              });
            }

            if (isCurrentActiveConv && String(incomingMsg.senderId) !== String(userId)) {
              void chatService.markRead(incomingConv.conversationId).then((res) => {
                setUnreadSummary(res.unread);
                setConversations((prev) =>
                  prev.map((c) =>
                    c.conversationId === incomingConv.conversationId ? res.conversation : c,
                  ),
                );
              });
            } else if (String(incomingMsg.senderId) !== String(userId)) {
              // Layer 2: Real-time Toast popup when message arrives from Buyer/Seller
              const roleBadge =
                incomingConv.viewerRole === 'SELLER' ? 'Khách hàng' : 'Gian hàng';
              const senderTitle = incomingMsg.isAutoReply
                ? `🤖 Phản hồi tự động từ ${incomingMsg.senderName}`
                : `💬 Bạn có 1 tin nhắn mới từ ${roleBadge}: ${incomingMsg.senderName}`;

              toast(senderTitle, {
                description: formatMessagePreviewForToast(incomingMsg),
                duration: 6000,
                action: {
                  label: 'Xem ngay',
                  onClick: () => {
                    setIsOpen(true);
                    setActiveTab('CHAT');
                    void selectConversation(incomingConv.conversationId);
                  },
                },
              });
            }
          } else if (data.type === 'chat.conversation.read' && data.conversationId) {
            if (data.unread) {
              setUnreadSummary(data.unread);
            }
            if (activeConvIdRef.current === data.conversationId && data.readAt) {
              setMessages((prev) =>
                prev.map((m) =>
                  String(m.senderId) === String(userId) && !m.readAt
                    ? { ...m, readAt: data.readAt! }
                    : m,
                ),
              );
            }
          } else if (data.type === 'chat.presence' && data.userId !== undefined) {
            setConversations((prev) =>
              prev.map((c) =>
                String(c.peer.userId) === String(data.userId)
                  ? { ...c, peer: { ...c.peer, isOnline: Boolean(data.isOnline) } }
                  : c,
              ),
            );
          } else if (data.type === 'chat.typing' && data.conversationId) {
            const convId = data.conversationId;
            setPeerTyping((prev) => ({ ...prev, [convId]: Boolean(data.isTyping) }));
            if (typingTimeoutsRef.current[convId]) {
              window.clearTimeout(typingTimeoutsRef.current[convId]);
            }
            if (data.isTyping) {
              typingTimeoutsRef.current[convId] = window.setTimeout(() => {
                setPeerTyping((prev) => ({ ...prev, [convId]: false }));
              }, 4000);
            }
          }
        } catch {
          // Ignore malformed WS frames
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        wsRef.current = null;
        if (!disposed) {
          const delay = Math.min(30_000, 3500 * Math.pow(2, reconnectAttempt));
          reconnectAttempt = Math.min(reconnectAttempt + 1, 5);
          reconnectTimer = window.setTimeout(connect, delay);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [userId, selectConversation]);

  const value = useMemo<ChatContextValue>(
    () => ({
      canUseBuyerAi,
      isOpen,
      isExpanded,
      activeTab,
      conversations,
      loadingConversations,
      activeConversationId,
      activeConversation,
      activeContext,
      messages,
      loadingMessages,
      sendingMessage,
      unreadSummary,
      wsConnected,
      peerTyping,
      sellerFaqs,
      searchQuery,
      filterMode,
      setSearchQuery,
      setFilterMode,
      setIsExpanded,
      setActiveTab,
      setActiveContext,
      openChat,
      closeChat,
      toggleChat,
      openAutoReplySettings,
      selectConversation,
      openChatWithContext,
      sendMessage,
      sendTypingSignal,
      refreshConversations,
    }),
    [
      canUseBuyerAi,
      isOpen,
      isExpanded,
      activeTab,
      conversations,
      loadingConversations,
      activeConversationId,
      activeConversation,
      activeContext,
      messages,
      loadingMessages,
      sendingMessage,
      unreadSummary,
      wsConnected,
      peerTyping,
      sellerFaqs,
      searchQuery,
      filterMode,
      openChat,
      closeChat,
      toggleChat,
      openAutoReplySettings,
      selectConversation,
      openChatWithContext,
      sendMessage,
      sendTypingSignal,
      refreshConversations,
    ],
  );

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat(): ChatContextValue {
  const ctx = useContext(ChatContext);
  if (!ctx) {
    throw new Error('useChat must be used within a ChatProvider');
  }
  return ctx;
}
