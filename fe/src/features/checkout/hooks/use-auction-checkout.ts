import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../../api/api-client';
import { auctionCheckoutService } from '../services/auction-checkout-service';
import { checkoutService } from '../services/checkout-service';
import type { AuctionCheckoutInput, AuctionCheckoutOptions } from '../types/auction-checkout-types';
import type { Address, PaymentMethod } from '../types/checkout-types';
type AuctionCheckoutFormInput = Omit<AuctionCheckoutInput, 'paymentMethod' | 'expectedShippingFee'> & { paymentMethod: Exclude<PaymentMethod, 'COD'> | '' };
type GhnQuote = { key: string } & ({ fee: number; estimated: boolean } | { error: string });
export function useAuctionCheckout(id: string) {
  const [options, setOptions] = useState<AuctionCheckoutOptions>(), [addresses, setAddresses] = useState<Address[]>([]);
  const [input, setInput] = useState<AuctionCheckoutFormInput>({ addressId: '', shippingMethod: 'GHN', paymentMethod: '' });
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [busy, setBusy] = useState(false), [attempt, setAttempt] = useState(0);
  const [quote, setQuote] = useState<GhnQuote>();
  const [quoteAttempt, setQuoteAttempt] = useState(0);
  const addressId = options?.auctionId === id && !options.existingOrderId ? input.addressId : undefined;
  const quoteKey = addressId ? `${id}:${addressId}:${quoteAttempt}` : undefined;
  const currentQuote = quote && quote.key === quoteKey ? quote : undefined;
  const shippingFee = input.shippingMethod === 'GHN' ? (currentQuote && 'fee' in currentQuote ? currentQuote.fee : undefined) : options?.shippingFees.GHTK;
  const locked = useRef(false), request = useRef<{ body: string; key: string } | undefined>(undefined), submitAbort = useRef<AbortController | null>(null);
  useEffect(() => () => submitAbort.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError(''); setOptions(undefined);
    void Promise.all([auctionCheckoutService.options(id, controller.signal), checkoutService.listAddresses(controller.signal)]).then(([value, list]) => {
      if (controller.signal.aborted) return;
      setOptions(value); setAddresses(list); setInput(current => ({ ...current, addressId: list.find(a => a.isDefault)?.addressId ?? list[0]?.addressId ?? '' }));
    }).catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Không tải được kết quả đấu giá.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, attempt]);
  useEffect(() => {
    if (!addressId || !quoteKey) return;
    const controller = new AbortController();
    void auctionCheckoutService.options(id, controller.signal, addressId).then(result => {
      if (controller.signal.aborted) return;
      if (result.existingOrderId) setOptions(result);
      else setQuote({ key: quoteKey, fee: result.shippingFees.GHN, estimated: result.ghnFeeEstimated });
    }).catch(cause => {
      if (!controller.signal.aborted) setQuote({ key: quoteKey, error: cause instanceof Error ? cause.message : 'Không lấy được phí vận chuyển GHN.' });
    });
    return () => controller.abort();
  }, [id, addressId, quoteKey]);
  async function submit() {
    if (locked.current || !options) return;
    if (!options.existingOrderId && !input.addressId) { setError('Vui lòng thêm và chọn địa chỉ giao hàng.'); return; }
    if (!options.existingOrderId && shippingFee === undefined) return;
    const paymentMethod = input.paymentMethod;
    if (!paymentMethod) { setError('Vui lòng chọn phương thức thanh toán.'); return; }
    const requestInput: AuctionCheckoutInput = {
      ...input,
      paymentMethod,
      ...(input.addressId ? {} : { addressId: undefined }),
      ...(options.existingOrderId ? {} : { expectedShippingFee: shippingFee }),
    };
    const body = JSON.stringify({ id, ...requestInput });
    if (request.current?.body !== body) request.current = { body, key: crypto.randomUUID() };
    locked.current = true; setBusy(true); setError(''); const controller = new AbortController(); submitAbort.current = controller;
    try {     const result = await auctionCheckoutService.create(id, requestInput, request.current.key, controller.signal);
      if (!controller.signal.aborted && result.orders[0]) {
        if (result.orders[0].paymentMethod === 'VIETQR') {
          window.location.hash = `#/buyer/checkout/payment?orderId=${encodeURIComponent(result.orders[0].orderId)}`;
        } else {
          window.location.hash = '#/buyer/orders';
        }
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(e instanceof Error ? e.message : 'Không tạo được đơn từ phiên đấu giá.');
        if (e instanceof ApiError && e.code === 'SHIPPING_FEE_CHANGED') setQuoteAttempt(current => current + 1);
      }
    }
    finally { locked.current = false; if (!controller.signal.aborted) setBusy(false); }
  }
  return { options, addresses, input, setInput, loading, error, busy, submit, shippingFee,
    ghnQuote: currentQuote, retryQuote: () => setQuoteAttempt(value => value + 1), retry: () => setAttempt(value => value + 1) };
}
