import type { ReactNode } from 'react';
import type { SellerAuctionCreateOptions, SellerAuctionFormData, SellerAuctionFormErrors } from '../types/seller-auction-types';

export interface SellerAuctionFieldsProps {
  form: SellerAuctionFormData;
  errors: SellerAuctionFormErrors;
  options: SellerAuctionCreateOptions | null;
  isEdit: boolean;
  disabled: boolean;
  productPicker?: ReactNode;
  onChange: <K extends keyof SellerAuctionFormData>(key: K, value: SellerAuctionFormData[K]) => void;
}
const inputClass = 'mt-2 block min-h-12 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-3 text-sm text-slate-800 outline-none transition focus:border-emerald-600 focus:bg-white focus:ring-3 focus:ring-emerald-600/10 aria-invalid:border-red-400 disabled:cursor-not-allowed disabled:opacity-60';
const cardClass = 'rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7';

export function SellerAuctionFields({ form, errors, options, isEdit, disabled, productPicker, onChange }: SellerAuctionFieldsProps) {
  const product = options?.items.find(item => item.productId === form.product_id);
  const message = (key: keyof SellerAuctionFormData) => errors[key] && <p id={`${key}-error`} className="mt-2 text-xs text-red-700">{errors[key]}</p>;
  const heading = (number: string, title: string, description: string) => <div className="mb-6 flex items-start gap-3">
    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-xs font-bold text-emerald-700">{number}</span>
    <div><h2 className="text-base font-semibold text-slate-900">{title}</h2><p className="mt-1 text-sm leading-5 text-slate-500">{description}</p></div>
  </div>;
  return <fieldset disabled={disabled} className="min-w-0 space-y-5">
    {!isEdit && <section className={cardClass}>
      {heading('01', 'Sản phẩm đấu giá', 'Chọn sản phẩm và phiên bản bạn muốn đưa lên đấu giá.')}
      <div className="grid gap-5 sm:grid-cols-2">
        {productPicker ?? <label className="text-sm font-medium" htmlFor="product_id">Sản phẩm <span className="text-red-600">*</span>
          <select id="product_id" className={inputClass} value={form.product_id} required aria-invalid={!!errors.product_id} aria-describedby={errors.product_id ? 'product_id-error' : undefined} onChange={e => onChange('product_id', e.target.value)}>
            <option value="">Chọn sản phẩm</option>{options?.items.map(item => <option key={item.productId} value={item.productId}>{item.productName}</option>)}
          </select>{message('product_id')}
        </label>}
        <label className="text-sm font-medium" htmlFor="sku_id">Phiên bản / SKU <span className="text-red-600">*</span>
          <div className="relative mt-2">
            <select id="sku_id" className={`${inputClass.replace('mt-2 ', '')} appearance-none pr-10`} disabled={!product} value={form.sku_id} required aria-invalid={!!errors.sku_id} aria-describedby={errors.sku_id ? 'sku_id-error' : undefined} onChange={e => onChange('sku_id', e.target.value)}>
              <option value="">Chọn phiên bản</option>{product?.skus.map(sku => <option key={sku.skuId} value={sku.skuId}>{sku.label === sku.skuCode ? 'Tiêu chuẩn' : sku.label} · Còn {sku.availableQuantity}</option>)}
            </select>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400"><path d="m6 9 6 6 6-6"/></svg>
          </div>{message('sku_id')}
        </label>
      </div>
    </section>}
    <section className={cardClass}>
      {heading(isEdit ? '01' : '02', 'Thiết lập giá', 'Giá được tính bằng Việt Nam Đồng (VNĐ).')}
      <div className="grid gap-5 sm:grid-cols-2">
        {(['starting_price', 'bid_increment', 'reserve_price'] as const).map(key => <label className={`text-sm font-medium ${key === 'reserve_price' ? 'sm:col-span-2' : ''}`} htmlFor={key} key={key}>
          {{ starting_price: 'Giá khởi điểm', bid_increment: 'Bước giá', reserve_price: 'Giá bảo lưu' }[key]}
          {key === 'reserve_price' ? <span className="ml-2 text-xs font-normal text-slate-400">Tùy chọn</span> : <span className="ml-1 text-red-600">*</span>}
          <div className="relative"><input id={key} className={`${inputClass} pr-16`} type="text" inputMode="numeric" required={key !== 'reserve_price'} maxLength={12} value={form[key]} aria-invalid={!!errors[key]} aria-describedby={errors[key] ? `${key}-error` : undefined} onChange={e => onChange(key, e.target.value)}/><span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">VNĐ</span></div>
          {message(key)}
        </label>)}
      </div>
    </section>
    <section className={cardClass}>
      {heading(isEdit ? '02' : '03', 'Thời gian & trạng thái', 'Thiết lập lịch diễn ra và cách lưu phiên đấu giá.')}
      <div className="grid gap-5 sm:grid-cols-2">
        {(['start_at', 'end_at'] as const).map(key => <label className="min-w-0 text-sm font-medium" htmlFor={key} key={key}>
          {key === 'start_at' ? 'Thời gian bắt đầu' : 'Thời gian kết thúc'} <span className="text-red-600">*</span>
          <input id={key} className={inputClass} type="datetime-local" required value={form[key]} aria-invalid={!!errors[key]} aria-describedby={errors[key] ? `${key}-error` : undefined} onChange={e => onChange(key, e.target.value)}/>{message(key)}
        </label>)}
      </div>
      {options && <p className="mt-4 text-xs text-slate-500">Thời lượng cho phép: từ {options.policy.minMinutes % 60 === 0 ? `${options.policy.minMinutes / 60} giờ` : `${options.policy.minMinutes} phút`} đến {options.policy.maxHours % 24 === 0 ? `${options.policy.maxHours / 24} ngày` : `${options.policy.maxHours} giờ`}.</p>}
      <label className="mt-6 block text-sm font-medium" htmlFor="status">Trạng thái khởi tạo
        <select id="status" className={inputClass} value={form.status} aria-invalid={!!errors.status} aria-describedby={errors.status ? 'status-error' : 'status-description'} onChange={e => onChange('status', e.target.value as SellerAuctionFormData['status'])}>
          <option value="DRAFT">Bản nháp</option><option value="SCHEDULED">Lên lịch</option>
        </select>{message('status')}
      </label>
      <p id="status-description" className="mt-3 text-xs leading-5 text-slate-500">{form.status === 'DRAFT' ? 'Lưu bản nháp để tiếp tục chỉnh sửa. Phiên chưa tự mở khi đến giờ bắt đầu.' : 'Phiên sẽ tự mở khi đến thời gian bắt đầu đã chọn.'}</p>
    </section>
  </fieldset>;
}
