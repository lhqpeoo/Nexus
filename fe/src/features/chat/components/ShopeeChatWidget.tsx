import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react';
import { toast } from 'sonner';
import { useAuth } from '../../../context/AuthContext';
import { formatVnd } from '../../../utils/currency';
import { useChat } from '../context/ChatContext';
import { chatService } from '../services/chat-service';
import type { ChatContextSnapshot, ChatMessageDto } from '../types/chat-types';
import { SellerAutoReplySettingsPanel } from './SellerAutoReplySettingsPanel';
import { useDraggableChatLauncher } from '../hooks/use-draggable-chat-launcher';
import { BuyerAiPanel } from '../../buyer-ai/components/BuyerAiPanel';
import { useBuyerAi } from '../../buyer-ai/hooks/use-buyer-ai';

const QUICK_EMOJIS = [
  '👋', '😊', '❤️', '👍', '🙏', '🎉', '🔥', '💯',
  '📦', '🚚', '⭐', '🤝', '✅', '📸', '💬', '🛒',
];

function formatShortTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();

  if (sameDay) {
    return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  }

  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
}

function formatMessageTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

function getInitials(name: string): string {
  return (
    name
      .split(' ')
      .filter(Boolean)
      .map((part) => part[0])
      .slice(-2)
      .join('')
      .toUpperCase() || 'NX'
  );
}

function ContextCardBubble({ snapshot }: { snapshot: ChatContextSnapshot }) {
  const badgeLabel =
    snapshot.type === 'PRODUCT'
      ? 'Sản phẩm'
      : snapshot.type === 'ORDER'
        ? 'Đơn hàng'
        : 'Phiên đấu giá';

  return (
    <div className="my-1 overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-800 shadow-xs">
      <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-[10.5px] font-semibold text-slate-500">
        <span>
          {snapshot.type === 'ORDER'
            ? 'Đang trao đổi về đơn hàng này'
            : snapshot.type === 'AUCTION'
              ? 'Đang trao đổi về phiên đấu giá này'
              : 'Đang trao đổi về sản phẩm này'}
        </span>
        <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-[#16835d]">
          {badgeLabel}
        </span>
      </div>

      <div className="flex items-center gap-3 p-3">
        {snapshot.thumbnailUrl ? (
          <img
            src={snapshot.thumbnailUrl}
            alt={snapshot.title}
            className="h-14 w-14 shrink-0 rounded-lg border border-slate-100 bg-slate-50 object-cover"
          />
        ) : (
          <div className="grid h-14 w-14 shrink-0 place-items-center rounded-lg bg-emerald-50 text-[10px] font-extrabold text-[#16835d]">
            NEXUS
          </div>
        )}

        <div className="min-w-0 flex-1">
          {snapshot.code && (
            <div className="truncate font-mono text-[10.5px] text-slate-500">
              ID: {snapshot.code}
            </div>
          )}

          <div className="line-clamp-1 text-xs font-bold text-slate-900">
            {snapshot.title}
          </div>

          {snapshot.price !== null && snapshot.price !== undefined && (
            <div className="mt-0.5 text-xs font-extrabold text-[#e63a43]">
              {formatVnd(snapshot.price)}
            </div>
          )}

          {snapshot.status && (
            <span className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
              {snapshot.status}
            </span>
          )}
        </div>

        {snapshot.targetUrl && (
          <a
            href={snapshot.targetUrl}
            className="shrink-0 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-[#16835d] no-underline hover:bg-emerald-100"
          >
            Xem →
          </a>
        )}
      </div>
    </div>
  );
}

export function ShopeeChatWidget() {
  const { session } = useAuth();

  const {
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
    selectConversation,
    sendMessage,
    sendTypingSignal,
  } = useChat();

  const [draft, setDraft] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastTypingSentAtRef = useRef<number>(0);

  const user = session?.user;
  const activeRole = user?.activeRole;
  const canShowChatWidget = Boolean(user && (activeRole === 'BUYER' || activeRole === 'SELLER'));
  const isSellerRole = Boolean(user?.roles?.includes('SELLER'));
  // Giữ cả hai hook để hỗ trợ kéo thả Chat và Buyer AI.
  const launcher = useDraggableChatLauncher(canShowChatWidget && !isOpen, () => openChat());
  const showAi = canUseBuyerAi && activeTab === 'AI_ASSISTANT';
  const ai = useBuyerAi(canUseBuyerAi ? user?.id : undefined, showAi && isOpen);

  useEffect(() => {
    if (isOpen && activeTab === 'CHAT') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, isOpen, activeTab, activeConversationId]);

  if (!user || !canShowChatWidget) return null;

  const handleSendText = async (e?: FormEvent) => {
    e?.preventDefault();

    const trimmed = draft.trim();
    if (!trimmed || sendingMessage || !activeConversationId) return;

    setDraft('');
    setEmojiOpen(false);
    sendTypingSignal(false);

    try {
      await sendMessage({
        messageType: 'TEXT',
        content: trimmed,
      });
    } catch {
      setDraft(trimmed);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSendText();
    }
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);

    const now = Date.now();

    if (val.trim().length > 0 && now - lastTypingSentAtRef.current > 2000) {
      lastTypingSentAtRef.current = now;
      sendTypingSignal(true);
    } else if (val.trim().length === 0) {
      sendTypingSignal(false);
    }
  };

  const handleSendActiveContext = async () => {
    if (!activeContext || !activeConversationId || sendingMessage) return;

    const messageType =
      activeContext.type === 'PRODUCT'
        ? 'PRODUCT_CARD'
        : activeContext.type === 'ORDER'
          ? 'ORDER_CARD'
          : 'AUCTION_CARD';

    await sendMessage({
      messageType,
      contextType: activeContext.type,
      contextId: activeContext.entityId,
      content:
        activeContext.type === 'ORDER'
          ? `Xin chào, mình muốn trao đổi về đơn hàng #${activeContext.code || activeContext.entityId}`
          : activeContext.type === 'AUCTION'
            ? `Xin chào, mình muốn hỏi về phiên đấu giá #${activeContext.code || activeContext.entityId}`
            : `Xin chào Shop, mình quan tâm đến sản phẩm "${activeContext.title}"`,
    });
  };

  const handleClickFaq = async (faqId: string) => {
    if (!activeConversationId || sendingMessage) return;
    await sendMessage({ faqId });
  };

  const handleUploadImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';

    if (!file || !activeConversationId) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error('Kích thước ảnh tối đa 5 MB.');
      return;
    }

    setUploadingImage(true);

    try {
      const imageUrl = await chatService.uploadImage(file);

      await sendMessage({
        messageType: 'IMAGE',
        attachmentUrl: imageUrl,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể tải ảnh lên.');
    } finally {
      setUploadingImage(false);
    }
  };

  // Collapsed Floating Pill at Bottom Right (Shopee style)
  if (!isOpen) {
    return (
      <div style={launcher.style} className="fixed bottom-4 right-5 z-[75] select-none">
        <button
          type="button"
          {...launcher.buttonProps}
          title="Bấm để mở chat, giữ và kéo để di chuyển"
          data-testid="shopee-chat-pill"
          className={`flex touch-none items-center gap-2.5 rounded-t-xl rounded-b-md border border-emerald-700/20 bg-[#16835d] px-4 py-2.5 text-white shadow-[0_8px_28px_rgba(13,95,69,0.32)] transition-colors hover:bg-[#0d5f45] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 ${launcher.dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        >
          <svg
            width="19"
            height="19"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4Z" />
          </svg>
          <span className="text-sm font-bold tracking-tight">Chat</span>
          {unreadSummary.totalUnread > 0 && (
            <span className="grid min-w-[20px] place-items-center rounded-full bg-[#e63a43] px-1.5 py-0.5 text-[11px] font-extrabold text-white shadow-xs">
              {unreadSummary.totalUnread > 99 ? '99+' : unreadSummary.totalUnread}
            </span>
          )}
        </button>
      </div>
    );
  }

  const isTypingInActive = Boolean(
    activeConversationId && peerTyping[activeConversationId],
  );

  return (
    <>
      <section
        ref={launcher.panelRef}
        style={launcher.panelStyle}
        aria-label="Cửa sổ Chat NEXUS"
        data-testid="shopee-chat-window"
        className={`fixed bottom-0 right-4 z-[80] flex max-h-[calc(100dvh-16px)] flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-[0_-4px_38px_rgba(15,23,42,0.18)] transition-[width,height] duration-200 max-sm:inset-x-0 max-sm:right-0 max-sm:h-[88vh] max-sm:w-full ${
          isExpanded
            ? 'h-[620px] w-[min(920px,calc(100vw-32px))]'
            : 'h-[510px] w-[min(730px,calc(100vw-32px))]'
        }`}
      >
        {/* TOP HEADER BAR */}
        <header
          {...launcher.panelHandleProps}
          title="Giữ và kéo để di chuyển cửa sổ chat"
          className={`flex h-[46px] shrink-0 touch-none select-none items-center justify-between border-b border-slate-200 bg-white px-4 ${launcher.panelDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        >
          <div className="flex items-center gap-2.5">
            <span className="text-[15px] font-extrabold tracking-tight text-[#16835d]">
              {showAi ? '✦ Trợ lý AI NEXUS' : 'Chat'}
            </span>
            {!showAi && unreadSummary.totalUnread > 0 && (
              <span className="text-xs font-bold text-[#e63a43]">
                ({unreadSummary.totalUnread})
              </span>
            )}
            {!showAi && (
              <span
                title={wsConnected ? 'Kết nối thời gian thực đang hoạt động' : 'Đang đồng bộ...'}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  wsConnected
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-amber-50 text-amber-700'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    wsConnected ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                {wsConnected ? 'Trực tuyến' : 'Đang kết nối'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {isSellerRole && !canUseBuyerAi && (
              <button
                type="button"
                onClick={() =>
                  setActiveTab(activeTab === 'AUTO_REPLY_SETTINGS' ? 'CHAT' : 'AUTO_REPLY_SETTINGS')
                }
                className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                  activeTab === 'AUTO_REPLY_SETTINGS'
                    ? 'border-[#16835d] bg-[#16835d] text-white'
                    : 'border-emerald-200 bg-emerald-50 text-[#16835d] hover:bg-emerald-100'
                }`}
                title="Cấu hình Tin nhắn tự động & Câu hỏi thường gặp (FAQ)"
              >
                ⚙️ Tự động trả lời & FAQ
              </button>
            )}

            {/* Nút mở rộng được giữ ở trạng thái comment như code gốc. */}
            {/* <button
              type="button"
              onClick={() => setIsExpanded((v) => !v)}
              title={isExpanded ? 'Thu nhỏ kích thước khung' : 'Mở rộng kích thước khung'}
              className="hidden sm:grid h-7 w-7 cursor-pointer place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              {isExpanded ? '🗗' : '🗖'}
            </button> */}

            <button
              type="button"
              onClick={closeChat}
              title="Thu gọn cửa sổ Chat"
              aria-label="Thu gọn cửa sổ Chat"
              className="grid h-7 w-7 cursor-pointer place-items-center rounded-md text-slate-500 hover:bg-rose-50 hover:text-rose-600"
            >
              ✕
            </button>
          </div>
        </header>

        {canUseBuyerAi && <div role="tablist" aria-label="Chọn loại trò chuyện" className="flex shrink-0 gap-2 border-b border-slate-100 bg-white px-4 py-2">
          <button type="button" role="tab" aria-selected={!showAi} onClick={() => setActiveTab('CHAT')}
            className={`cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 ${!showAi ? 'bg-emerald-700 text-white' : 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-800'}`}>Nhắn người bán{unreadSummary.buyerUnread > 0 ? ` (${unreadSummary.buyerUnread})` : ''}</button>
          <button type="button" role="tab" aria-selected={showAi} onClick={() => setActiveTab('AI_ASSISTANT')}
            className={`cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 ${showAi ? 'bg-emerald-700 text-white' : 'text-emerald-700 hover:bg-emerald-50'}`}>✦ Trợ lý AI</button>
        </div>}

        {/* BODY: Either Seller Auto-Reply Settings Panel OR 2-Column Shopee Chat */}
        {showAi ? (
          <BuyerAiPanel state={ai} active onOpenProduct={closeChat} />
        ) : activeTab === 'AUTO_REPLY_SETTINGS' && isSellerRole ? (
          <SellerAutoReplySettingsPanel onBackToChat={() => setActiveTab('CHAT')} />
        ) : (
          <div className="flex min-h-0 flex-1 divide-x divide-slate-200">
            {/* LEFT COLUMN: CONVERSATION LIST */}
            <aside className="flex w-[250px] shrink-0 flex-col bg-white max-sm:w-[195px]">
              {/* Search & Filter */}
              <div className="flex items-center gap-1.5 border-b border-slate-100 p-2.5">
                <div className="relative flex-1">
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm theo tên..."
                    className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-2.5 pr-2 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-[#16835d] focus:bg-white focus:outline-none"
                  />
                </div>

                <select
                  aria-label="Lọc tin nhắn"
                  value={filterMode}
                  onChange={(e) => setFilterMode(e.target.value as 'ALL' | 'UNREAD')}
                  className="rounded-md border border-slate-200 bg-white px-1.5 py-1.5 text-[11px] font-semibold text-slate-600 focus:border-[#16835d] focus:outline-none"
                >
                  <option value="ALL">Tất cả</option>
                  <option value="UNREAD">Chưa đọc</option>
                </select>
              </div>

              {/* Conversation Items */}
              <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                {loadingConversations && conversations.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    Đang tải hội thoại...
                  </div>
                ) : conversations.length === 0 ? (
                  <div className="p-6 text-center">
                    <p className="text-xs font-semibold text-slate-600">
                      Chưa có cuộc trò chuyện
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                      Bấm nút “Chat ngay” tại trang Sản phẩm, Đơn hàng hoặc Đấu giá để bắt đầu trao đổi.
                    </p>
                  </div>
                ) : (
                  conversations.map((conv) => {
                    const isSelected = conv.conversationId === activeConversationId;
                    const hasUnread = conv.unreadCount > 0;

                    return (
                      <button
                        key={conv.conversationId}
                        type="button"
                        onClick={() => void selectConversation(conv.conversationId)}
                        className={`flex w-full cursor-pointer items-center gap-2.5 px-3 py-2.5 text-left transition ${
                          isSelected
                            ? 'bg-emerald-50/90'
                            : hasUnread
                              ? 'bg-red-50/30 hover:bg-slate-50'
                              : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="relative shrink-0">
                          <div className="grid h-10 w-10 place-items-center rounded-full bg-[#dff3ea] text-xs font-extrabold text-[#0d684b]">
                            {getInitials(conv.peer.fullName)}
                          </div>

                          <span
                            title={conv.peer.isOnline ? 'Đang trực tuyến' : 'Ngoại tuyến'}
                            className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-white ${
                              conv.peer.isOnline ? 'bg-emerald-500' : 'bg-slate-300'
                            }`}
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span
                              className={`truncate text-xs ${
                                hasUnread
                                  ? 'font-extrabold text-slate-900'
                                  : 'font-bold text-slate-800'
                              }`}
                            >
                              {conv.peer.fullName}
                            </span>

                            <span className="shrink-0 text-[10px] text-slate-400">
                              {formatShortTime(conv.lastMessageAt || conv.updatedAt)}
                            </span>
                          </div>

                          <div className="mt-0.5 flex items-center justify-between gap-1.5">
                            <p
                              className={`m-0 truncate text-[11px] ${
                                hasUnread
                                  ? 'font-semibold text-slate-800'
                                  : 'text-slate-500'
                              }`}
                            >
                              {conv.lastMessagePreview || 'Bắt đầu cuộc trò chuyện'}
                            </p>

                            {hasUnread && (
                              <span className="grid min-w-[17px] shrink-0 place-items-center rounded-full bg-[#e63a43] px-1 text-[10px] font-bold text-white">
                                {conv.unreadCount > 99 ? '99+' : conv.unreadCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* RIGHT COLUMN: ACTIVE CHAT THREAD */}
            <div className="flex min-w-0 flex-1 flex-col bg-[#f8fafb]">
              {!activeConversation ? (
                <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                  <div className="mb-3 grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-2xl text-[#16835d]">
                    💬
                  </div>

                  <h3 className="text-sm font-bold text-slate-800">
                    Chào mừng đến với NEXUS Chat
                  </h3>

                  <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500">
                    Chọn một hội thoại bên trái để xem tin nhắn, tư vấn sản phẩm và hỗ trợ đơn hàng trực tiếp.
                  </p>
                </div>
              ) : (
                <>
                  {/* Peer Topbar */}
                  <div className="flex h-[46px] shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="truncate text-xs font-extrabold text-slate-900">
                        {activeConversation.peer.fullName}
                      </span>

                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-[#16835d]">
                        {activeConversation.viewerRole === 'BUYER' ? 'Gian hàng' : 'Khách mua'}
                      </span>

                      {activeConversation.peer.reputationScore !== null && (
                        <span className="hidden sm:inline-block text-[10.5px] text-slate-500">
                          · Uy tín <b className="text-[#16835d]">{activeConversation.peer.reputationScore}</b>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          activeConversation.peer.isOnline ? 'bg-emerald-500' : 'bg-slate-300'
                        }`}
                      />
                      <span>
                        {activeConversation.peer.isOnline ? 'Đang hoạt động' : 'Tạm vắng'}
                      </span>
                    </div>
                  </div>

                  {/* Shopee-Style Safety Warning Banner */}
                  <div className="border-b border-amber-200/80 bg-[#fffbeb] px-3.5 py-2 text-[11px] leading-snug text-amber-900">
                    <strong className="font-bold text-amber-800">⚠️ LƯU Ý:</strong> Vui lòng chỉ mua-bán và thanh toán trực tiếp trên hệ thống <strong>NEXUS</strong>, không chuyển khoản hoặc đặt cọc riêng bên ngoài để luôn được bảo vệ quyền lợi bạn nhé!
                  </div>

                  {/* Sticky Context Banner (Product / Order / Auction currently being discussed) */}
                  {activeContext && (
                    <div className="flex items-center justify-between gap-3 border-b border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {activeContext.thumbnailUrl ? (
                          <img
                            src={activeContext.thumbnailUrl}
                            alt=""
                            className="h-9 w-9 shrink-0 rounded-md border border-white object-cover"
                          />
                        ) : (
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-white text-[10px] font-bold text-[#16835d]">
                            NX
                          </span>
                        )}

                        <div className="min-w-0">
                          <div className="truncate text-[11px] font-bold text-slate-800">
                            {activeContext.title}
                          </div>

                          <div className="text-[10.5px] font-semibold text-[#e63a43]">
                            {activeContext.price !== null && activeContext.price !== undefined
                              ? formatVnd(activeContext.price)
                              : activeContext.subtitle}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={sendingMessage}
                          onClick={() => void handleSendActiveContext()}
                          className="cursor-pointer rounded-lg bg-[#16835d] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0d5f45] disabled:opacity-50"
                        >
                          Gửi thẻ này
                        </button>

                        <button
                          type="button"
                          onClick={() => setActiveContext(null)}
                          className="cursor-pointer px-1 text-xs text-slate-400 hover:text-slate-700"
                          title="Ẩn thẻ đính kèm"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Messages Timeline */}
                  <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
                    {loadingMessages && messages.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-400">
                        Đang tải lịch sử trò chuyện...
                      </div>
                    ) : messages.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-400">
                        Hãy gửi lời chào đầu tiên tới{' '}
                        <strong className="text-slate-600">
                          {activeConversation.peer.fullName}
                        </strong>
                        !
                      </div>
                    ) : (
                      messages.map((msg: ChatMessageDto) => {
                        const isMine = String(msg.senderId) === String(user.id);

                        return (
                          <div
                            key={msg.messageId}
                            className={`flex flex-col ${
                              isMine ? 'items-end' : 'items-start'
                            }`}
                          >
                            {msg.isAutoReply && (
                              <span className="mb-1 inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                🤖 Tin nhắn phản hồi tự động từ Shop
                              </span>
                            )}

                            {msg.contextSnapshot && (
                              <div className="w-[min(320px,85%)]">
                                <ContextCardBubble snapshot={msg.contextSnapshot} />
                              </div>
                            )}

                            {msg.attachmentUrl && (
                              <button
                                type="button"
                                onClick={() => setPreviewImageUrl(msg.attachmentUrl)}
                                className="my-1 cursor-pointer overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-xs"
                              >
                                <img
                                  src={msg.attachmentUrl}
                                  alt="Ảnh đính kèm"
                                  className="max-h-48 max-w-[230px] rounded-lg object-cover"
                                />
                              </button>
                            )}

                            {msg.content && (
                              <div
                                className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed shadow-2xs ${
                                  isMine
                                    ? 'rounded-br-xs bg-[#16835d] text-white'
                                    : msg.isAutoReply
                                      ? 'rounded-bl-xs border border-emerald-200 bg-emerald-50/70 text-slate-800'
                                      : 'rounded-bl-xs border border-slate-200 bg-white text-slate-800'
                                }`}
                              >
                                <p className="m-0 whitespace-pre-wrap break-words">
                                  {msg.content}
                                </p>
                              </div>
                            )}

                            <div className="mt-1 flex items-center gap-1.5 px-1 text-[10px] text-slate-400">
                              <span>{formatMessageTime(msg.createdAt)}</span>

                              {isMine && (
                                <span
                                  className={
                                    msg.readAt ? 'font-semibold text-[#16835d]' : ''
                                  }
                                >
                                  {msg.readAt ? '· ✓✓ Đã xem' : '· ✓ Đã gửi'}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}

                    {isTypingInActive && (
                      <div className="flex items-center gap-2 text-[11px] italic text-slate-400">
                        <span className="inline-block h-2 w-2 animate-ping rounded-full bg-emerald-500" />
                        {activeConversation.peer.fullName} đang nhập tin nhắn...
                      </div>
                    )}

                    <div ref={messagesEndRef} />
                  </div>

                  {/* Quick FAQ Chips for Buyer */}
                  {activeConversation.viewerRole === 'BUYER' && sellerFaqs.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto border-t border-slate-200/80 bg-white px-3 py-1.5 whitespace-nowrap">
                      <span className="text-[10.5px] font-bold text-[#16835d]">
                        💬 Hỏi nhanh:
                      </span>

                      {sellerFaqs.map((faq) => (
                        <button
                          key={faq.id}
                          type="button"
                          disabled={sendingMessage}
                          onClick={() => void handleClickFaq(faq.id)}
                          className="cursor-pointer rounded-full border border-emerald-200 bg-emerald-50/60 px-2.5 py-1 text-[10.5px] font-medium text-slate-700 transition hover:border-[#16835d] hover:bg-emerald-100 hover:text-[#16835d] disabled:opacity-50"
                        >
                          {faq.question}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Composer Area */}
                  <form
                    onSubmit={(e) => void handleSendText(e)}
                    className="relative border-t border-slate-200 bg-white p-2.5"
                  >
                    {emojiOpen && (
                      <div className="absolute bottom-full left-2 mb-2 grid grid-cols-8 gap-1 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                        {QUICK_EMOJIS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => {
                              setDraft((prev) => prev + em);
                              setEmojiOpen(false);
                            }}
                            className="cursor-pointer rounded p-1.5 text-base hover:bg-slate-100"
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    )}

                    <textarea
                      rows={2}
                      value={draft}
                      onChange={(e) => handleDraftChange(e.target.value)}
                      onKeyDown={handleKeyDown}
                      placeholder="Nhập nội dung tin nhắn..."
                      className="w-full resize-none border-0 bg-transparent px-1.5 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none"
                    />

                    <div className="mt-1 flex items-center justify-between border-t border-slate-100 pt-1.5">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setEmojiOpen((v) => !v)}
                          title="Chèn biểu tượng cảm xúc"
                          className="cursor-pointer rounded-md px-2 py-1 text-sm text-slate-500 hover:bg-slate-100"
                        >
                          😊
                        </button>

                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => void handleUploadImage(e)}
                          className="hidden"
                        />

                        <button
                          type="button"
                          disabled={uploadingImage}
                          onClick={() => fileInputRef.current?.click()}
                          title="Đính kèm hình ảnh (JPG/PNG/WebP tối đa 5MB)"
                          className="cursor-pointer rounded-md px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                        >
                          {uploadingImage ? '⏳ Đang tải ảnh...' : '🖼️ Hình ảnh'}
                        </button>
                      </div>

                      <button
                        type="submit"
                        disabled={!draft.trim() || sendingMessage}
                        className="cursor-pointer rounded-lg bg-[#16835d] px-3.5 py-1.5 text-xs font-bold text-white shadow-2xs transition hover:bg-[#0d5f45] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Gửi ➤
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Image Lightbox Modal */}
      {previewImageUrl && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewImageUrl(null)}
          className="fixed inset-0 z-[95] grid place-items-center bg-black/75 p-4"
        >
          <div className="relative max-h-[90vh] max-w-[90vw]">
            <img
              src={previewImageUrl}
              alt="Xem ảnh phóng to"
              className="max-h-[85vh] max-w-full rounded-xl object-contain shadow-2xl"
            />

            <button
              type="button"
              onClick={() => setPreviewImageUrl(null)}
              className="absolute -right-3 -top-3 grid h-8 w-8 cursor-pointer place-items-center rounded-full bg-white text-sm font-bold text-slate-800 shadow-md"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </>
  );
}
