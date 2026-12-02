import { NotificationDialog } from './NotificationDialog';
import { Icon } from '../../../components/common/primitives';
import { notificationPresentation } from '../types/seller-notification-presentation';
import { inventoryActions, inventoryQuantity } from '../types/seller-inventory-types';
import { groupLabels, notificationDate, notificationStatus, safeNotificationLink, type SellerNotification } from '../types/seller-notification-types';
export interface SellerNotificationDetailProps { item: SellerNotification; onClose: () => void }
export function SellerNotificationDetail({ item, onClose }: SellerNotificationDetailProps) {
  const link = safeNotificationLink(item.relatedUrl);
  const event = notificationPresentation(item);
  return <NotificationDialog title="Chi tiết thông báo" onClose={onClose}>
    <div className="space-y-5 p-6 text-sm">
      <div className="flex items-center gap-3"><span className={`grid size-11 shrink-0 place-items-center rounded-xl ring-1 ring-inset ${event.icon}`}><Icon name={event.iconName} size={20} /></span>
        <div className="space-y-1"><span className={`inline-flex rounded-md px-2 py-1 text-[11px] font-semibold ring-1 ring-inset ${event.badge}`}>{event.label}</span><p className="text-xs text-slate-400">{groupLabels[item.group]}</p></div></div>
      <h3 className="text-xl font-semibold">{item.title}</h3>
      <p className="whitespace-pre-wrap leading-7 text-slate-600">{item.content}</p>
      {item.notificationType === 'InventoryAdjusted' && <section aria-label="Chi tiết điều chỉnh kho" className="space-y-4 rounded-xl border border-violet-100 bg-violet-50/40 p-4">
        <h4 className="text-sm font-semibold text-violet-900">Chi tiết điều chỉnh kho</h4>
        {item.inventoryAdjustment ? <>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 text-xs"><dt className="text-slate-500">Thao tác</dt><dd className="font-medium text-slate-800">{inventoryActions[item.inventoryAdjustment.action]}</dd>
            <dt className="text-slate-500">Số lượng thay đổi</dt><dd className="font-semibold text-slate-800">{inventoryQuantity(item.inventoryAdjustment.quantity)}</dd></dl>
          <div className="border-t border-violet-100 pt-3"><p className="mb-2 text-xs font-semibold text-slate-600">Lý do điều chỉnh</p>
            <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-800">{item.inventoryAdjustment.reason ?? 'Bản ghi điều chỉnh này không lưu lý do.'}</p></div>
        </> : <p className="text-xs leading-6 text-slate-500">Chưa có thông tin điều chỉnh chi tiết cho thông báo này.</p>}
      </section>}
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 rounded-xl bg-slate-50 p-4 text-xs">
        <dt className="text-slate-500">Kênh nhận</dt><dd>{item.channel === 'PUSH' ? 'Trong ứng dụng' : 'Email'}</dd>
        <dt className="text-slate-500">Thời gian tạo</dt><dd>{notificationDate(item.createdAt)}</dd>
        <dt className="text-slate-500">Trạng thái gửi</dt><dd>{notificationStatus(item.status, item.channel)}</dd>
        <dt className="text-slate-500">Thời gian gửi</dt><dd>{notificationDate(item.sentAt)}</dd>
        <dt className="text-slate-500">Trạng thái đọc</dt><dd>{item.readAt ? 'Đã đọc' : 'Chưa đọc'}</dd>
      </dl>
      {item.mandatory && <p className="text-xs text-slate-500">Đây là thông báo giao dịch bắt buộc.</p>}
      <div className="flex justify-end gap-3">
        <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-4 py-2">Đóng</button>
        {link && <a href={link} onClick={onClose} className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white">Xem nội dung liên quan →</a>}
      </div>
    </div>
  </NotificationDialog>;
}
