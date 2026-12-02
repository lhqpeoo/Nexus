import type { AuctionStatus } from '../types/seller-auction-types';

export function formatAuctionPaymentCountdown(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
}

const vndFormatter = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
});

const dateTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/**
 * Format chuỗi tiền tệ (starting_price, current_price, ...) sang chuẩn VNĐ bằng Intl.NumberFormat
 */
export function formatAuctionVnd(rawValue: string | number | null | undefined): string {
  if (rawValue === null || rawValue === undefined || rawValue === '') {
    return vndFormatter.format(0);
  }
  const numericValue = typeof rawValue === 'number' ? rawValue : Number(rawValue);
  if (!Number.isFinite(numericValue)) {
    return vndFormatter.format(0);
  }
  return vndFormatter.format(numericValue);
}

/**
 * Format chuỗi ngày giờ ISO (start_at, end_at, ...) ra định dạng ngày giờ chuẩn Việt Nam
 */
export function formatAuctionDateTime(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return isoString;
  return dateTimeFormatter.format(parsed);
}

export const AUCTION_STATUS_LABELS: Record<AuctionStatus, string> = {
  DRAFT: 'Bản nháp',
  SCHEDULED: 'Sắp diễn ra',
  ACTIVE: 'Đang diễn ra',
  ENDED: 'Đã kết thúc',
  SETTLED: 'Đã thanh toán',
  CANCELLED: 'Đã hủy',
};

export const AUCTION_STATUS_BADGE_CLASSES: Record<AuctionStatus, string> = {
  DRAFT: 'bg-amber-50 text-amber-700 border-amber-200',
  SCHEDULED: 'bg-sky-50 text-sky-700 border-sky-200',
  ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ENDED: 'bg-slate-100 text-slate-700 border-slate-200',
  SETTLED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200',
};

/** Presentation only; elapsed client time never changes the server's auction status. */
export function auctionTiming(item: {status: string;start_at: string;end_at: string},now: number) {
  if (!['ACTIVE','SCHEDULED'].includes(item.status)) return {label:item.status==='DRAFT'?'Chưa lên lịch':AUCTION_STATUS_LABELS[item.status as AuctionStatus]??item.status,urgent:false};
  const scheduled=item.status==='SCHEDULED',target=Date.parse(scheduled?item.start_at:item.end_at),remaining=target-now;
  if (!Number.isFinite(target)) return {label:'Chưa có thời gian',urgent:false};
  if (remaining<=0) return {label:'Đang chờ cập nhật trạng thái',urgent:false};
  const minutes=Math.ceil(remaining/60000),days=Math.floor(minutes/1440),hours=Math.floor(minutes%1440/60);
  const duration=days?`${days} ngày ${hours} giờ`:hours?`${hours} giờ ${minutes%60} phút`:`${minutes} phút`;
  return {label:scheduled?`Bắt đầu sau ${duration}`:`Còn ${duration}`,urgent:!scheduled&&remaining<=3600000};
}

export function canConfigureAuction(item: {status: string;start_at: string},now=Date.now()) {
  return item.status==='DRAFT'||(item.status==='SCHEDULED'&&Date.parse(item.start_at)>now);
}
