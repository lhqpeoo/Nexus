import type { SellerAuctionCreateOptions, SellerAuctionFormData, SellerAuctionFormErrors } from '../types/seller-auction-types';

export function toAuctionLocalDate(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2,'0');
  return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
export function validateAuctionForm(input: SellerAuctionFormData, policy?: SellerAuctionCreateOptions['policy'], now = Date.now(), isEdit = false): SellerAuctionFormErrors {
  const errors: SellerAuctionFormErrors = {};
  const minMinutes = policy?.minMinutes ?? 60;
  const maxHours = policy?.maxHours ?? 168;
  const money = (value: string) => /^[1-9]\d{0,11}$/.test(value);
  if (!isEdit && !input.product_id) errors.product_id = 'Vui lòng chọn sản phẩm.';
  if (!isEdit && !input.sku_id) errors.sku_id = 'Vui lòng chọn SKU còn tồn kho.';
  if (!money(input.starting_price)) errors.starting_price = 'Nhập giá khởi điểm là số nguyên dương VNĐ (tối đa 12 chữ số).';
  if (!money(input.bid_increment)) errors.bid_increment = 'Nhập bước giá là số nguyên dương VNĐ.';
  else if (policy && BigInt(input.bid_increment) < BigInt(policy.minIncrement)) errors.bid_increment = `Bước giá tối thiểu ${policy.minIncrement} VNĐ.`;
  if (input.reserve_price && (!money(input.reserve_price) || (money(input.starting_price) && BigInt(input.reserve_price) < BigInt(input.starting_price))))
    errors.reserve_price = 'Giá bảo lưu phải là số nguyên lớn hơn hoặc bằng giá khởi điểm.';
  const start = new Date(input.start_at).getTime(), end = new Date(input.end_at).getTime();
  if (!Number.isFinite(start) || start <= now) errors.start_at = 'Thời gian bắt đầu phải ở tương lai.';
  if (!Number.isFinite(end) || end <= start) errors.end_at = 'Thời gian kết thúc phải sau thời gian bắt đầu.';
  else if (end-start < minMinutes*60000 || end-start > maxHours*3600000)
    errors.end_at = `Thời lượng phiên phải từ ${minMinutes} phút đến ${maxHours} giờ.`;
  if (!['DRAFT', 'SCHEDULED'].includes(input.status)) errors.status = 'Chọn bản nháp hoặc lên lịch; hệ thống tự mở khi đến giờ.';
  return errors;
}
