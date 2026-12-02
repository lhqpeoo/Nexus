import { Button } from '../../../components/common/primitives';
import { formatCurrency, formatVnd } from '../../../utils/currency';
import { useCheckoutPage } from '../hooks/use-checkout-page';
import { methods, shippingMethods } from '../types/checkout-presentation';
import { CheckoutAddressDialog } from './CheckoutAddressDialog';
import { CheckoutAddressDelete } from './CheckoutAddressDelete';

const addressField = 'h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 focus-visible:border-emerald-600 focus-visible:outline-emerald-600 disabled:bg-slate-50';
export function CheckoutPage() {
  const { cart, cartStatus, cartError, canCheckout, reload, items, addresses, selectedAddressId, setSelectedAddressId, paymentMethod, setPaymentMethod,
    shippingMethod, setShippingMethod, quote, ghnQuote, isShippingQuotePending, addressForm, showAddressForm, editingAddressId, openAddressForm, setShowAddressForm, loading, savingAddress, submitting, error, quoteError, addressError,
    isBuyNow, buyNowItem, buyNowLoading, buyNowError,
    provinces, districts, wards, loadingProvinces, loadingDistricts, loadingWards,
    onAddressChange, onProvinceChange, onDistrictChange, onWardChange, saveAddress, submitOrder,
    addressToDelete, confirmAddressDeletion, deleteAddress } = useCheckoutPage();
  if (loading || (isBuyNow ? buyNowLoading : cartStatus === 'idle' || cartStatus === 'loading')) {
    return <div className="mx-auto max-w-[1180px] p-10 text-center text-[11px] text-[#718096]" role="status">Đang tải thông tin checkout…</div>;
  }

  const selectedSubtotal = items.reduce(
    (sum, item) => sum + BigInt(item.unitPrice) * BigInt(item.quantity),
    0n,
  ).toString();
  const subtotal = quote?.subtotal ?? selectedSubtotal;
  const selectedShipping = shippingMethods.find(method => method.value === shippingMethod);
  const estimatedShippingFee = selectedShipping?.fee ?? 0;
  const shippingFee = quote?.shippingFee ?? estimatedShippingFee;
  const totalAmount = quote?.totalAmount ?? (BigInt(String(subtotal)) + BigInt(estimatedShippingFee)).toString();
  return (
    <div data-ui="buyer-checkout-page" className="mx-auto max-w-[1180px] p-[28px_20px_54px]">
      <h1 className="mb-1 text-[25px] font-bold text-[#17243a]">Thanh toán</h1>
      <p className="mb-6 text-[10px] text-[#718096]">Chọn địa chỉ giao hàng và phương thức thanh toán cho đơn hàng.</p>
      {(error || (isBuyNow ? buyNowItem && buyNowError : cartError)) && <p role="alert" className="mb-4 rounded border border-[#f0c9cc] bg-[#fff5f5] p-3 text-[10px] text-[#b4232d]">{error || (isBuyNow ? buyNowError : cartError)}</p>}
      {!isBuyNow && cartStatus === 'error' && !cart ? (
        <section className="rounded-lg border border-[#e2e9e5] bg-white p-8 text-center"><Button variant="secondary" onClick={() => void reload()}>Tải lại giỏ hàng</Button></section>
      ) : items.length === 0 ? (
        <section className="rounded-lg border border-[#e2e9e5] bg-white p-8 text-center">
          <p className="text-[11px] text-[#718096]">{isBuyNow ? buyNowError || 'Không thể tải sản phẩm mua ngay.' : 'Giỏ hàng trống. Hãy thêm sản phẩm trước khi checkout.'}</p>
          <a href="#/buyer/products" className="text-[10px] font-bold text-[#16835d]">Đi đến sản phẩm</a>
        </section>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)_320px] items-start gap-5">
          <div className="flex flex-col gap-5">
            <section className="rounded-lg border border-[#e2e9e5] bg-white p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="m-0 text-[14px] text-[#26344a]">Địa chỉ giao hàng</h2>
                <Button variant="secondary" disabled={savingAddress || submitting} onClick={() => openAddressForm()}>Thêm địa chỉ</Button>
              </div>
              {addresses.length === 0 && <p className="text-[10px] text-[#718096]">Bạn chưa lưu địa chỉ giao hàng.</p>}
              <div className="flex flex-col gap-2">
                {addresses.map(address => (
                  <div key={address.addressId} className={`flex items-center rounded border ${selectedAddressId === address.addressId ? 'border-[#16835d] bg-[#f2faf6]' : 'border-[#e5eaf0]'}`}>
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 p-3">
                      <input type="radio" name="shipping-address" value={address.addressId} checked={selectedAddressId === address.addressId} onChange={() => setSelectedAddressId(address.addressId)} />
                      <span className="text-[10px] text-[#536178]">
                        <strong className="text-[#26344a]">{address.recipientName} · {address.phone}</strong>
                        {address.isDefault && <small className="ml-2 rounded bg-[#e8f7f0] px-2 py-1 text-[8px] text-[#16835d]">Mặc định</small>}
                        <span className="mt-1 block">{[address.addressLine, address.ward, address.district, address.province, address.postalCode].filter(Boolean).join(', ')}</span>
                      </span>
                    </label>
                    <button
                      type="button"
                      aria-label={`Sửa địa chỉ của ${address.recipientName}, ${address.addressLine}`}
                      disabled={savingAddress || submitting}
                      onClick={() => openAddressForm(address)}
                      className="mr-2 grid size-9 shrink-0 cursor-pointer place-items-center rounded text-[#166b4e] hover:bg-[#e8f7f0] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                        <path d="m16 3 5 5-12 12-6 1 1-6L16 3ZM13 6l5 5" />
                      </svg>
                    </button>
                    <CheckoutAddressDelete address={address} confirming={addressToDelete?.addressId === address.addressId}
                      disabled={savingAddress || submitting} deleting={savingAddress} error={addressError}
                      onRequest={() => confirmAddressDeletion(address)} onClose={() => confirmAddressDeletion(null)} onDelete={() => void deleteAddress()} />
                  </div>
                ))}
              </div>
              {showAddressForm && (
                <CheckoutAddressDialog title={editingAddressId ? 'Sửa địa chỉ giao hàng' : 'Thêm địa chỉ giao hàng'} saving={savingAddress} onClose={() => setShowAddressForm(false)}>
                  <form key={editingAddressId ?? 'new'} onSubmit={event => void saveAddress(event)}>
                    <fieldset disabled={savingAddress} className="m-0 grid min-w-0 grid-cols-1 gap-4 border-0 px-5 py-5 sm:grid-cols-2 sm:px-6">
                        {([
                          ['recipientName', 'Người nhận'],
                          ['phone', 'Số điện thoại'],
                          ['addressLine', 'Địa chỉ'],
                        ] as const).map(([field, label]) => (
                          <label key={field} className={`flex flex-col gap-1.5 text-xs font-medium text-slate-700 ${field === 'addressLine' ? 'sm:col-span-2' : ''}`}>
                            {label}
                            <input
                              required
                              value={addressForm[field]}
                              onChange={event => onAddressChange(field, event.target.value)}
                              className={addressField}
                            />
                          </label>
                        ))}
                        <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700 sm:col-span-2">
                          Tỉnh / thành phố
                          <select required value={addressForm.ghnProvinceId ?? ''} onChange={event => onProvinceChange(event.target.value)} disabled={loadingProvinces} className={addressField}>
                            <option value="">{loadingProvinces ? 'Đang tải…' : 'Chọn tỉnh / thành phố'}</option>
                            {provinces.map(province => <option key={province.provinceId} value={province.provinceId}>{province.provinceName}</option>)}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
                          Quận / huyện
                          <select required value={addressForm.ghnDistrictId ?? ''} onChange={event => onDistrictChange(event.target.value)} disabled={addressForm.ghnProvinceId === null || loadingDistricts} className={addressField}>
                            <option value="">{loadingDistricts ? 'Đang tải…' : 'Chọn quận / huyện'}</option>
                            {districts.map(district => <option key={district.districtId} value={district.districtId}>{district.districtName}</option>)}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
                          Phường / xã
                          <select required value={addressForm.ghnWardCode ?? ''} onChange={event => onWardChange(event.target.value)} disabled={addressForm.ghnDistrictId === null || loadingWards} className={addressField}>
                            <option value="">{loadingWards ? 'Đang tải…' : 'Chọn phường / xã'}</option>
                            {wards.map(ward => <option key={ward.wardCode} value={ward.wardCode}>{ward.wardName}</option>)}
                          </select>
                        </label>
                        <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2">
                          <input type="checkbox" className="size-4 accent-emerald-700" checked={addressForm.isDefault} onChange={event => onAddressChange('isDefault', event.target.checked)} />
                          Đặt làm địa chỉ mặc định
                        </label>
                    </fieldset>
                    {addressError && <p role="alert" className="mx-5 mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700 sm:mx-6">{addressError}</p>}
                    <footer className="sticky bottom-0 flex justify-end gap-2 border-t border-slate-100 bg-white px-5 py-4 sm:px-6">
                      <Button type="button" variant="secondary" disabled={savingAddress} onClick={() => setShowAddressForm(false)}>Hủy</Button>
                      <Button type="submit" disabled={savingAddress || submitting || loadingProvinces || loadingDistricts || loadingWards}>
                        {savingAddress ? 'Đang lưu…' : editingAddressId ? 'Lưu thay đổi' : 'Lưu địa chỉ'}
                      </Button>
                    </footer>
                  </form>
                </CheckoutAddressDialog>
              )}
            </section>

            <section className="rounded-lg border border-[#e2e9e5] bg-white p-5">
              <h2 className="mb-4 mt-0 text-[14px] text-[#26344a]">Đơn vị vận chuyển</h2>
              <div className="grid gap-2">
                {shippingMethods.map(method => (
                  <label key={method.value} onClick={() => setShippingMethod(method.value)} className={`flex cursor-pointer items-start gap-3 rounded border p-3 ${shippingMethod === method.value ? 'border-[#16835d] bg-[#f2faf6]' : 'border-[#e5eaf0]'}`}>
                    <input type="radio" name="shipping-method" value={method.value} checked={shippingMethod === method.value} onChange={() => setShippingMethod(method.value)} />
                    <span className="flex-1 text-[10px] text-[#26344a]"><strong>{method.label}</strong><small className="mt-1 block text-[9px] text-[#718096]">{method.detail}</small></span>
                    <strong className="whitespace-nowrap text-[10px] text-[#16835d]">
                      {method.value === 'GHN'
                        ? isShippingQuotePending ? 'Đang tính phí…' : formatVnd(ghnQuote?.shippingFee ?? method.fee)
                        : formatVnd(method.fee)}
                    </strong>
                  </label>
                ))}
              </div>
            </section>

            <section className="rounded-lg border border-[#e2e9e5] bg-white p-5">
              <h2 className="mb-4 mt-0 text-[14px] text-[#26344a]">Phương thức thanh toán</h2>
              <div className="grid gap-2">
                {methods.map(method => (
                  <label key={method.value} onClick={() => setPaymentMethod(method.value)} className={`flex cursor-pointer items-start gap-3 rounded border p-3 ${paymentMethod === method.value ? 'border-[#16835d] bg-[#f2faf6]' : 'border-[#e5eaf0]'}`}>
                    <input type="radio" name="payment-method" value={method.value} checked={paymentMethod === method.value} onChange={() => setPaymentMethod(method.value)} />
                    <span className="text-[10px] text-[#26344a]"><strong>{method.label}</strong><small className="mt-1 block text-[9px] text-[#718096]">{method.detail}</small></span>
                  </label>
                ))}
              </div>
            </section>

            <section className="rounded-lg border border-[#e2e9e5] bg-white p-5">
              <h2 className="mb-3 mt-0 text-[14px] text-[#26344a]">Sản phẩm</h2>
              <div className="flex flex-col divide-y divide-[#edf1ef]">
                {items.map(item => (
                  <div key={item.skuId} className="flex items-center justify-between gap-4 py-3 text-[10px]">
                    <span className="text-[#536178]">{item.name} <small>× {item.quantity}</small></span>
                    <strong className="whitespace-nowrap text-[#26344a]">{formatCurrency((BigInt(item.unitPrice) * BigInt(item.quantity)).toString())}</strong>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <aside className="sticky top-[125px] rounded-lg border border-[#e2e9e5] bg-white p-5">
            <h2 className="mt-0 text-[14px] text-[#26344a]">Tóm tắt đơn hàng</h2>
            <div className="my-3 flex justify-between text-[10px] text-[#718096]"><span>Tổng tiền hàng</span><strong className="text-[#26344a]">{quote ? formatVnd(quote.subtotal) : formatCurrency(subtotal)}</strong></div>
            <div className="my-3 flex justify-between text-[10px] text-[#718096]"><span>Phí vận chuyển ({shippingMethod})</span><strong className="text-[#26344a]">{isShippingQuotePending ? 'Đang tính phí…' : formatVnd(shippingFee)}</strong></div>
            {quoteError && <p role="alert" className="text-[9px] text-[#b4232d]">{quoteError}</p>}
            <div className="my-4 flex justify-between border-t border-dashed border-[#d6e2dc] pt-4 text-[11px] font-bold text-[#26344a]"><span>Tổng thanh toán</span><strong className="text-[15px] text-[#16835d]">{isShippingQuotePending ? 'Đang cập nhật…' : formatCurrency(totalAmount)}</strong></div>
            <Button disabled={submitting || savingAddress || isShippingQuotePending || !canCheckout || !selectedAddressId || !paymentMethod || !shippingMethod || items.length === 0} onClick={() => void submitOrder()}>
              {submitting ? 'Đang tạo đơn…' : 'Xác nhận đặt hàng'}
            </Button>
            <p className="mb-0 mt-3 text-[8px] leading-5 text-[#718096]">
              Phí vận chuyển được tính một lần theo hãng đã chọn. Chuyển khoản VietQR sẽ được xác nhận sau khi hệ thống nhận được webhook thanh toán hợp lệ.
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}
