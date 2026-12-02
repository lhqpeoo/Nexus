import { adminOrderLabels, normalizeAdminStatus } from '../types/admin-order-types';

const statusColors: Record<string, string> = {
  PAID: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  SUCCEEDED: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  DELIVERED: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  COMPLETED: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  RESOLVED: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  CANCELLED: 'border-red-200 bg-red-50 text-red-800',
  FAILED: 'border-red-200 bg-red-50 text-red-800',
  PAYMENT_FAILED: 'border-red-200 bg-red-50 text-red-800',
  DELIVERY_FAILED: 'border-red-200 bg-red-50 text-red-800',
  EXPIRED: 'border-red-200 bg-red-50 text-red-800',
  REJECTED: 'border-red-200 bg-red-50 text-red-800',
  PENDING: 'border-amber-200 bg-amber-50 text-amber-800',
  PENDING_PAYMENT: 'border-amber-200 bg-amber-50 text-amber-800',
  PROCESSING: 'border-amber-200 bg-amber-50 text-amber-800',
  PACKING: 'border-amber-200 bg-amber-50 text-amber-800',
  CONFIRMED: 'border-amber-200 bg-amber-50 text-amber-800',
  READY_FOR_PICKUP: 'border-amber-200 bg-amber-50 text-amber-800',
  PAYMENT_REVIEW: 'border-amber-200 bg-amber-50 text-amber-800',
  REQUESTED: 'border-amber-200 bg-amber-50 text-amber-800',
  OPEN: 'border-amber-200 bg-amber-50 text-amber-800',
  IN_REVIEW: 'border-amber-200 bg-amber-50 text-amber-800',
  SHIPPING: 'border-blue-200 bg-blue-50 text-blue-800',
  DELIVERING: 'border-blue-200 bg-blue-50 text-blue-800',
  PICKED_UP: 'border-blue-200 bg-blue-50 text-blue-800',
  IN_TRANSIT: 'border-blue-200 bg-blue-50 text-blue-800',
  APPROVED: 'border-blue-200 bg-blue-50 text-blue-800',
  REFUND_PENDING: 'border-violet-200 bg-violet-50 text-violet-800',
  REFUNDED: 'border-violet-200 bg-violet-50 text-violet-800',
  RETURNED: 'border-violet-200 bg-violet-50 text-violet-800',
};

export function AdminOrderStatusBadge({ status, label }: { status: string; label?: string }) {
  status = normalizeAdminStatus(status);
  return <span className={`inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${statusColors[status] ?? 'border-slate-200 bg-slate-100 text-slate-700'}`}>
    <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
    {label ?? adminOrderLabels[status] ?? status}
  </span>;
}
