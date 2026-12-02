import { useAuctionCheckout } from '../hooks/use-auction-checkout';
import { formatVnd } from '../../../utils/currency';
import { methods } from '../types/checkout-presentation';
import type { PaymentMethod } from '../types/checkout-types';
type AuctionPaymentMethod = Exclude<PaymentMethod, 'COD'>;
const auctionPaymentMethods = methods
  .filter(method => method.value !== 'COD')
  .map(method => ({
    ...method,
    label: method.value === 'VIETQR' ? method.label : `${method.label} (Coming soon)`,
  }));
export interface AuctionWinnerCheckoutProps { auctionId: string }
export function AuctionWinnerCheckout({ auctionId }: AuctionWinnerCheckoutProps) {
  const state = useAuctionCheckout(auctionId), { options, input } = state;
  const ghnFee = state.ghnQuote && 'fee' in state.ghnQuote ? state.ghnQuote : undefined;
  const ghnError = state.ghnQuote && 'error' in state.ghnQuote ? state.ghnQuote.error : '';
  return <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 text-slate-800">
    <a href={`#/buyer/auctions/${encodeURIComponent(auctionId)}`} className="text-sm text-emerald-700">← Kết quả đấu giá</a>
    <h1 className="text-2xl font-bold">Đơn hàng từ phiên đấu giá</h1>
    {state.loading ? <p role="status" className="p-8 text-sm text-slate-500">Đang tải kết quả và địa chỉ giao hàng…</p> : <>
      {state.error && <p role="alert" className="rounded-lg bg-rose-50 p-4 text-sm text-rose-700">{state.error}<button type="button" disabled={state.busy} onClick={state.retry} className="ml-3 underline">Tải lại</button></p>}
      {options && (options.existingOrderId ? <section className="space-y-4 rounded-xl border border-emerald-100 bg-white p-6"><p className="text-sm">Phiên này đã được chuyển thành đơn hàng. Không cần tạo lại.</p><label className="block text-sm font-medium">Phương thức thanh toán<select required value={input.paymentMethod} onChange={event => state.setInput(current => ({ ...current, paymentMethod: event.target.value as AuctionPaymentMethod | '' }))} className="mt-2 w-full rounded-lg border border-slate-200 p-3"><option value="">Chọn phương thức thanh toán</option>{auctionPaymentMethods.map(method => <option key={method.value} value={method.value}>{method.label}</option>)}</select></label><button type="button" disabled={state.busy || !input.paymentMethod} onClick={() => void state.submit()} className="font-semibold text-emerald-700 disabled:opacity-50">{state.busy ? 'Đang mở thanh toán…' : 'Tiếp tục thanh toán →'}</button></section> : <form onSubmit={event => { event.preventDefault(); void state.submit(); }} className="space-y-5 rounded-xl border border-emerald-900/10 bg-white p-6">
        <div><p className="text-xs text-slate-500">{options.auctionCode}</p><h2 className="mt-2 text-lg font-bold">{options.productName}</h2><p className="mt-2 text-sm">Giá trúng đấu giá: <strong className="text-emerald-700">{formatVnd(options.finalPrice)}</strong></p><p className="mt-2 text-xs text-slate-500">Hạn thanh toán: {new Date(options.deadline).toLocaleString('vi-VN')}</p></div>
        <fieldset disabled={state.busy} className="space-y-4 disabled:opacity-60">
          <label className="block text-sm font-medium">Địa chỉ giao hàng<select required value={input.addressId} onChange={event => state.setInput(current => ({ ...current, addressId: event.target.value }))} className="mt-2 w-full rounded-lg border border-slate-200 p-3"><option value="">Chọn địa chỉ</option>{state.addresses.map(address => <option key={address.addressId} value={address.addressId}>{address.recipientName} · {address.addressLine} · {address.province}</option>)}</select></label>
          {!state.addresses.length && <p className="text-xs text-amber-800">Chưa có địa chỉ. <a href="#/buyer/profile" className="underline">Thêm địa chỉ trong hồ sơ</a> rồi quay lại trang này.</p>}
          <label className="block text-sm font-medium">Vận chuyển<select value={input.shippingMethod} onChange={event => state.setInput(current => ({ ...current, shippingMethod: event.target.value as 'GHN' | 'GHTK' }))} className="mt-2 w-full rounded-lg border border-slate-200 p-3"><option value="GHN">GHN{ghnFee ? ` · ${formatVnd(ghnFee.fee)}${ghnFee.estimated ? ' (tạm tính)' : ''}` : ''}</option><option value="GHTK">GHTK · {formatVnd(options.shippingFees.GHTK)}</option></select></label>
          <label className="block text-sm font-medium">Phương thức thanh toán<select required value={input.paymentMethod} onChange={event => state.setInput(current => ({ ...current, paymentMethod: event.target.value as AuctionPaymentMethod | '' }))} className="mt-2 w-full rounded-lg border border-slate-200 p-3"><option value="">Chọn phương thức thanh toán</option>{auctionPaymentMethods.map(method => <option key={method.value} value={method.value}>{method.label}</option>)}</select></label>
        </fieldset>
        {input.shippingMethod === 'GHN' && ghnError ? (
          <p role="alert" className="text-sm text-rose-700">{ghnError} <button type="button" onClick={state.retryQuote} className="ml-2 underline">Thử lại</button></p>
        ) : (
          <p role="status" className="text-sm font-semibold">
            {state.shippingFee === undefined ? (input.addressId ? 'Đang tính phí vận chuyển…' : 'Chọn địa chỉ để xem phí vận chuyển.')
              : `Phí vận chuyển: ${formatVnd(state.shippingFee)}${input.shippingMethod === 'GHN' && ghnFee?.estimated ? ' (tạm tính)' : ''}`}
          </p>
        )}
        <p className="text-xs leading-6 text-slate-500">Giá trúng và lượng hàng được máy chủ xác minh từ kết quả phiên. Đơn hàng và giao dịch thanh toán dùng chung luồng Checkout; VietQR sẽ được xác nhận qua callback của máy chủ.</p>
        <button type="submit" disabled={state.busy || !input.addressId || !input.paymentMethod || state.shippingFee === undefined} className="w-full rounded-lg bg-emerald-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{state.busy ? 'Đang tạo đơn…' : 'Tiếp tục thanh toán'}</button>
      </form>)}
    </>}
  </main>;
}
