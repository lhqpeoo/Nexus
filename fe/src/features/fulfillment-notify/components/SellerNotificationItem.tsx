import { Icon } from '../../../components/common/primitives';
import { notificationPresentation } from '../types/seller-notification-presentation';
import { groupLabels, notificationDate, notificationStatus, type SellerNotification } from '../types/seller-notification-types';

export interface SellerNotificationItemProps { item: SellerNotification; busy: boolean; onOpen: (notificationId: string) => void }
export function SellerNotificationItem({ item, busy, onOpen }: SellerNotificationItemProps) {
  const event = notificationPresentation(item), unread = !item.readAt;
  return <li>
    <button type="button" disabled={busy} onClick={() => onOpen(item.notificationId)}
      className={`flex w-full gap-4 border-l-4 p-4 text-left transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600 disabled:opacity-60 sm:p-5 ${unread ? `bg-slate-50/50 ${event.accent}` : 'border-l-transparent bg-white'}`}>
      <span className={`mt-0.5 grid size-11 shrink-0 place-items-center rounded-xl ring-1 ring-inset ${event.icon}`}><Icon name={event.iconName} size={20} /></span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span className={`inline-flex rounded-md px-2 py-1 text-[10px] font-semibold ring-1 ring-inset ${event.badge}`}>{event.label}</span>
          <span className="flex items-center gap-3 text-[10px] text-slate-400"><span>{notificationDate(item.createdAt)}</span>
            <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 font-medium ${unread ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-500'}`}>
              {unread && <span aria-hidden="true" className="size-1.5 rounded-full bg-blue-500" />}{unread ? 'Chưa đọc' : 'Đã đọc'}
            </span>
          </span>
        </span>
        <span className={`mt-2 block text-sm leading-6 text-slate-800 ${unread ? 'font-semibold' : 'font-medium'}`}>{item.title}</span>
        <span className="mt-1 block truncate text-xs leading-5 text-slate-500">{item.content}</span>
        <span className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-slate-400"><span>{groupLabels[item.group]}</span><span aria-hidden="true">·</span><span>{notificationStatus(item.status, item.channel)}</span>{item.mandatory && <span className="font-medium text-slate-500">· Bắt buộc</span>}</span>
      </span>
    </button>
  </li>;
}
