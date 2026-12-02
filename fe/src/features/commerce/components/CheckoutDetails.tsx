import { Icon } from "../../../components/common/primitives"

export interface CheckoutDetailsProps { name?: string; email?: string; disabled?: boolean }

const fieldClass = "mt-2 block min-h-11 w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-navy outline-brand placeholder:text-slate-400 disabled:bg-slate-50 disabled:opacity-60"

/** UI only: recipient details remain in this form and are not submitted or persisted. */
export function CheckoutDetails({ name = "", email = "", disabled = false }: CheckoutDetailsProps) {
  return <div className="space-y-5">
    <section className="rounded-xl border border-line bg-white p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-base font-semibold text-navy"><span className="rounded-lg bg-brand-soft p-2 text-brand"><Icon name="truck" size={18} /></span>Thông tin nhận hàng</h2>
      <p className="mt-2 text-xs leading-relaxed text-slate-500">Điền thông tin người nhận và địa chỉ giao hàng.</p>
      <fieldset disabled={disabled} className="mt-5 grid gap-4 sm:grid-cols-2">
        <legend className="sr-only">Địa chỉ nhận hàng</legend>
        <label htmlFor="checkout-recipient" className="text-xs font-medium text-navy">Họ và tên người nhận <span className="text-red-600">*</span><input id="checkout-recipient" name="recipientName" autoComplete="shipping name" defaultValue={name} required maxLength={150} placeholder="Nhập họ và tên" className={fieldClass} /></label>
        <label htmlFor="checkout-phone" className="text-xs font-medium text-navy">Số điện thoại <span className="text-red-600">*</span><input id="checkout-phone" name="phone" type="tel" autoComplete="shipping tel" required maxLength={20} placeholder="Nhập số điện thoại" className={fieldClass} /></label>
        <label htmlFor="checkout-email" className="text-xs font-medium text-navy sm:col-span-2">Email<input id="checkout-email" name="email" type="email" autoComplete="email" defaultValue={email} maxLength={254} placeholder="Email nhận thông tin đơn hàng" className={fieldClass} /></label>
        <label htmlFor="checkout-province" className="text-xs font-medium text-navy">Tỉnh / Thành phố <span className="text-red-600">*</span><input id="checkout-province" name="province" autoComplete="shipping address-level1" required maxLength={100} placeholder="Nhập tỉnh / thành phố" className={fieldClass} /></label>
        <label htmlFor="checkout-district" className="text-xs font-medium text-navy">Quận / Huyện <span className="text-red-600">*</span><input id="checkout-district" name="district" autoComplete="shipping address-level2" required maxLength={100} placeholder="Nhập quận / huyện" className={fieldClass} /></label>
        <label htmlFor="checkout-ward" className="text-xs font-medium text-navy">Phường / Xã <span className="text-red-600">*</span><input id="checkout-ward" name="ward" autoComplete="shipping address-level3" required maxLength={100} placeholder="Nhập phường / xã" className={fieldClass} /></label>
        <label htmlFor="checkout-address" className="text-xs font-medium text-navy">Địa chỉ cụ thể <span className="text-red-600">*</span><input id="checkout-address" name="addressLine" autoComplete="shipping street-address" required maxLength={500} placeholder="Số nhà, tên đường, tòa nhà…" className={fieldClass} /></label>
        <label htmlFor="checkout-note" className="text-xs font-medium text-navy sm:col-span-2">Ghi chú đơn hàng <span className="font-normal text-slate-400">(không bắt buộc)</span><textarea id="checkout-note" name="note" rows={3} maxLength={1000} placeholder="Ví dụ: Gọi trước khi giao hàng…" className={fieldClass} /></label>
      </fieldset>
    </section>
    <section className="rounded-xl border border-line bg-white p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-base font-semibold text-navy"><span className="rounded-lg bg-brand-soft p-2 text-brand"><Icon name="lock" size={18} /></span>Phương thức thanh toán</h2>
      <div className="mt-5 flex items-start gap-3 rounded-lg border border-brand/30 bg-brand-soft p-4"><Icon name="shield" size={20} /><div><h3 className="text-sm font-semibold text-navy">Thanh toán qua Stripe</h3><p className="mt-1 text-xs leading-relaxed text-slate-500">Thông tin thanh toán sẽ được nhập tại bước thanh toán bảo mật.</p></div><span className="ml-auto shrink-0 rounded bg-white px-2 py-1 text-[10px] font-semibold text-slate-500">Sắp có</span></div>
    </section>
  </div>
}
