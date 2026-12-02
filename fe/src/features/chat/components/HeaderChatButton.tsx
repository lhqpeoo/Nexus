import { Icon } from '../../../components/common/primitives';
import { tailwindClasses } from '../../../styles/tailwind-variants';
import { useChat } from '../context/ChatContext';

export function HeaderChatButton({ variant = 'default' }: { variant?: 'default' | 'seller' }) {
  const { isOpen, toggleChat, unreadSummary, canUseBuyerAi } = useChat();
  const count = unreadSummary.totalUnread;

  return (
    <button
      type="button"
      onClick={toggleChat}
      aria-label={count > 0 ? `Tin nhắn, ${count} tin nhắn chưa đọc` : 'Mở hộp thư tin nhắn'}
      aria-expanded={isOpen}
      title={count > 0 ? `Bạn có ${count} tin nhắn chưa đọc` : canUseBuyerAi ? 'Nhắn người bán & Trợ lý AI' : 'Chat với Người bán / Khách hàng'}
      className={`relative grid h-10 w-10 cursor-pointer place-items-center rounded-lg transition focus-visible:outline-2 focus-visible:outline-emerald-600 ${
        isOpen
          ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
          : variant === 'seller'
            ? 'text-slate-600 hover:bg-slate-100 hover:text-emerald-700'
            : 'text-[#526079] hover:bg-[#edf8f3] hover:text-[#16835d]'
      }`}
    >
      <Icon name="message" size={18} />
      {count > 0 && (
        <span
          data-testid="header-chat-unread-badge"
          className={`${tailwindClasses('header-count-badge')} animate-pulse`}
          aria-hidden="true"
        >
          {count > 99 ? '99+' : count}
        </span>
      )}
    </button>
  );
}
