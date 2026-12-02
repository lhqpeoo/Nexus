import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useCart } from '../../commerce/hooks/use-cart';
import { useCartActions } from '../../commerce/hooks/use-cart-actions';
import { productService } from '../../catalog/services/catalog-service';
import type { CartItem } from '../../commerce/types/cart-types';
import { checkoutService } from '../services/checkout-service';
import { CheckoutSubmission } from '../services/checkout-submission';
import { toast } from 'sonner';
import { emptyAddress, validateCheckoutData } from '../types/checkout-presentation';
import type { Address, AddressPayload, GhnDistrict, GhnProvince, GhnWard, PaymentMethod, ShippingMethod, ShippingQuote } from '../types/checkout-types';

type CheckoutItem = Pick<CartItem, 'cartItemId' | 'skuId' | 'name' | 'unitPrice' | 'quantity' | 'maxQuantity' | 'availability'>;
type BuyNowSelection = { skuId: string; productId: string; quantity: number } | { error: string };

export function parseBuyNowSelection(query: string): BuyNowSelection | null {
  const params = new URLSearchParams(query.startsWith('?') ? query.slice(1) : query);
  if (!params.has('buyNowSku')) return null;

  const skuId = params.get('buyNowSku')?.trim() ?? '';
  const productId = params.get('buyNowProductId')?.trim() ?? '';
  const quantity = Number(params.get('buyNowQuantity'));
  if (!skuId || !productId || !Number.isSafeInteger(quantity) || quantity < 1) {
    return { error: 'Thông tin sản phẩm mua ngay không hợp lệ. Vui lòng chọn lại sản phẩm.' };
  }
  return { skuId, productId, quantity };
}

export function useCheckoutPage() {
  const { cart, status: cartStatus, error: cartError, removingItemIds, draftQuantities, canCheckout: cartCanCheckout, reload } = useCart();
  const { removeItemsBySkuIds } = useCartActions();
  const buyNowSelection = useMemo(() => {
    const query = window.location.search?.slice(1) || window.location.hash.split('?')[1] || '';
    return parseBuyNowSelection(query);
  }, []);
  const isBuyNow = buyNowSelection !== null;
  const [buyNowItem, setBuyNowItem] = useState<CheckoutItem | null>(null);
  const [buyNowLoading, setBuyNowLoading] = useState(
    buyNowSelection !== null && !('error' in buyNowSelection),
  );
  const [buyNowError, setBuyNowError] = useState(
    buyNowSelection && 'error' in buyNowSelection ? buyNowSelection.error : '',
  );
  useEffect(() => {
    if (!buyNowSelection || 'error' in buyNowSelection) return;
    const controller = new AbortController();
    setBuyNowLoading(true);
    setBuyNowError('');
    void productService.getProductById(buyNowSelection.productId, controller.signal)
      .then(({ data: product }) => {
        if (controller.signal.aborted) return;
        const sku = product.skus.find(item => item.skuId === buyNowSelection.skuId);
        if (!sku) throw new Error('Không tìm thấy phân loại sản phẩm đã chọn.');
        const available = sku.status === 'ACTIVE' && sku.availableQuantity >= buyNowSelection.quantity;
        setBuyNowItem({
          cartItemId: `buy-now:${sku.skuId}`,
          skuId: sku.skuId,
          name: [product.productName, sku.variantName].filter(Boolean).join(' — '),
          unitPrice: String(sku.price),
          quantity: buyNowSelection.quantity,
          maxQuantity: sku.availableQuantity,
          availability: available ? 'AVAILABLE' : 'OUT_OF_STOCK',
        });
        if (!available) setBuyNowError('Sản phẩm hiện không đủ tồn kho cho số lượng đã chọn.');
      })
      .catch(cause => {
        if (!controller.signal.aborted) {
          setBuyNowError(cause instanceof Error ? cause.message : 'Không tải được thông tin sản phẩm.');
        }
      })
      .finally(() => { if (!controller.signal.aborted) setBuyNowLoading(false); });
    return () => controller.abort();
  }, [buyNowSelection]);
  const selectedSkuIds = useMemo(() => {
    const query = window.location.search?.slice(1) || window.location.hash.split('?')[1] || '';
    const selected = new URLSearchParams(query).get('skus');
    return selected === null ? null : new Set(selected.split(',').filter(skuId => /^\d+$/.test(skuId)));
  }, []);
  const items = useMemo<CheckoutItem[]>(() => {
    if (isBuyNow) return buyNowItem ? [buyNowItem] : [];
    const visibleItems = cart?.items.filter(item => !removingItemIds.includes(item.cartItemId)) ?? [];
    return selectedSkuIds === null ? visibleItems : visibleItems.filter(item => selectedSkuIds.has(item.skuId));
  }, [buyNowItem, cart?.items, isBuyNow, removingItemIds, selectedSkuIds]);
  const canCheckout = (isBuyNow
    ? Boolean(buyNowItem) && !buyNowError
    : cartCanCheckout) && items.length > 0 && items.every(item =>
    item.availability === 'AVAILABLE' && (draftQuantities[item.cartItemId] ?? item.quantity) <= item.maxQuantity,
  );
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const quoteItems = useMemo(() => items.map(item => ({
    skuId: item.skuId,
    quantity: isBuyNow ? item.quantity : draftQuantities[item.cartItemId] ?? item.quantity,
  })), [draftQuantities, isBuyNow, items]);
  const selectedAddress = addresses.find(address => address.addressId === selectedAddressId);
  const quoteContextKey = JSON.stringify({
    addressId: selectedAddressId,
    districtId: selectedAddress?.ghnDistrictId,
    wardCode: selectedAddress?.ghnWardCode,
    items: quoteItems,
  });
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('COD');
  const [shippingMethod, setShippingMethod] = useState<ShippingMethod>('GHN');
  const [quotes, setQuotes] = useState<Partial<Record<ShippingMethod, { contextKey: string; quote: ShippingQuote }>>>({});
  const [lastAttemptedQuoteContextKey, setLastAttemptedQuoteContextKey] = useState('');
  const [isCalculatingShipping, setIsCalculatingShipping] = useState(false);
  const [addressForm, setAddressForm] = useState<AddressPayload>(emptyAddress);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [provinces, setProvinces] = useState<GhnProvince[]>([]);
  const [districts, setDistricts] = useState<GhnDistrict[]>([]);
  const [wards, setWards] = useState<GhnWard[]>([]);
  const [loadingProvinces, setLoadingProvinces] = useState(false);
  const [loadingDistricts, setLoadingDistricts] = useState(false);
  const [loadingWards, setLoadingWards] = useState(false);
  const [loading, setLoading] = useState(true);
  const [savingAddress, setSavingAddress] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submission = useRef(new CheckoutSubmission()), locked = useRef(false), alive = useRef(true), request = useRef<AbortController | null>(null);
  const shippingQuoteRequest = useRef<AbortController | null>(null), quoteRequestId = useRef(0);
  useEffect(() => { alive.current = true; return () => { alive.current = false; request.current?.abort(); }; }, []);
  const [error, setError] = useState('');
  const [addressError, setAddressError] = useState('');
  const [addressToDelete, setAddressToDelete] = useState<Address | null>(null);
  const [quoteError, setQuoteError] = useState('');
  const selectedQuote = quotes[shippingMethod];
  const quote = selectedQuote?.contextKey === quoteContextKey ? selectedQuote.quote : null;
  const ghnQuote = quotes.GHN?.contextKey === quoteContextKey ? quotes.GHN.quote : null;
  const quoteIsApplicable = Boolean(selectedAddressId && items.length > 0 && canCheckout);
  const isShippingQuotePending = quoteIsApplicable && (
    isCalculatingShipping || lastAttemptedQuoteContextKey !== quoteContextKey
  );

  useEffect(() => {
    const controller = new AbortController();
    void checkoutService.listAddresses(controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setAddresses(result);
        const preferred = result.find(address => address.isDefault) ?? result[0];
        if (preferred) setSelectedAddressId(preferred.addressId);
      })
      .catch(cause => {
        if (!controller.signal.aborted) {
          const message = cause instanceof Error ? cause.message : 'Không tải được địa chỉ giao hàng.';
          setError(message);
          toast.error(message);
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!showAddressForm) return;
    const controller = new AbortController();
    setLoadingProvinces(true);
    setAddressError('');
    void checkoutService.getGhnProvinces(controller.signal)
      .then(result => { if (!controller.signal.aborted) setProvinces(result); })
      .catch(cause => {
        if (!controller.signal.aborted) {
          const message = cause instanceof Error ? cause.message : 'Không tải được danh sách tỉnh / thành phố.';
          setAddressError(message);
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoadingProvinces(false); });
    return () => controller.abort();
  }, [showAddressForm]);

  useEffect(() => {
    if (!showAddressForm || addressForm.ghnProvinceId === null) {
      setDistricts([]);
      setLoadingDistricts(false);
      return;
    }
    const controller = new AbortController();
    setLoadingDistricts(true);
    void checkoutService.getGhnDistricts(addressForm.ghnProvinceId, controller.signal)
      .then(result => { if (!controller.signal.aborted) setDistricts(result); })
      .catch(cause => {
        if (!controller.signal.aborted) {
          const message = cause instanceof Error ? cause.message : 'Không tải được danh sách quận / huyện.';
          setAddressError(message);
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoadingDistricts(false); });
    return () => controller.abort();
  }, [addressForm.ghnProvinceId, showAddressForm]);

  useEffect(() => {
    if (!showAddressForm || addressForm.ghnDistrictId === null) {
      setWards([]);
      setLoadingWards(false);
      return;
    }
    const controller = new AbortController();
    setLoadingWards(true);
    void checkoutService.getGhnWards(addressForm.ghnDistrictId, controller.signal)
      .then(result => { if (!controller.signal.aborted) setWards(result); })
      .catch(cause => {
        if (!controller.signal.aborted) {
          const message = cause instanceof Error ? cause.message : 'Không tải được danh sách phường / xã.';
          setAddressError(message);
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoadingWards(false); });
    return () => controller.abort();
  }, [addressForm.ghnDistrictId, showAddressForm]);

  useEffect(() => {
    const requestId = ++quoteRequestId.current;
    shippingQuoteRequest.current?.abort();
    if (!selectedAddressId || items.length === 0 || !canCheckout) {
      shippingQuoteRequest.current = null;
      setIsCalculatingShipping(false);
      setQuoteError('');
      setLastAttemptedQuoteContextKey('');
      return;
    }
    const controller = new AbortController();
    shippingQuoteRequest.current = controller;
    setIsCalculatingShipping(true);
    setQuoteError('');
    const methods: ShippingMethod[] = ['GHN', 'GHTK'];
    void Promise.all(methods.map(async method => {
      try {
        const quote = await checkoutService.calculateShipping({
          addressId: selectedAddressId,
          items: quoteItems,
          shippingMethod: method,
        }, controller.signal);
        return { method, success: true as const, quote };
      } catch (cause) {
        return { method, success: false as const, cause };
      }
    })).then(results => {
      if (controller.signal.aborted || requestId !== quoteRequestId.current) return;
      setQuotes(current => {
        const next = { ...current };
        for (const result of results) {
          if (result.success) next[result.method] = { contextKey: quoteContextKey, quote: result.quote };
        }
        return next;
      });
      const failed = results.find(result => !result.success);
      if (failed && !failed.success) {
        const message = failed.cause instanceof Error ? failed.cause.message : 'Không tính được phí vận chuyển.';
        setQuoteError(message);
        toast.error(message);
      } else {
        setQuoteError('');
      }
      setLastAttemptedQuoteContextKey(quoteContextKey);
    }).finally(() => {
      if (!controller.signal.aborted && requestId === quoteRequestId.current) setIsCalculatingShipping(false);
    });
    return () => {
      controller.abort();
      if (shippingQuoteRequest.current === controller) shippingQuoteRequest.current = null;
    };
  }, [canCheckout, items.length, quoteContextKey, quoteItems, selectedAddressId]);

  const onAddressChange = (key: keyof AddressPayload, value: string | boolean) => {
    setAddressForm(current => ({ ...current, [key]: value }));
    setAddressError('');
  };

  const onProvinceChange = (provinceId: string) => {
    const province = provinces.find(item => String(item.provinceId) === provinceId);
    setDistricts([]);
    setWards([]);
    setAddressForm(current => ({
      ...current,
      province: province?.provinceName ?? '',
      ghnProvinceId: province?.provinceId ?? null,
      district: '',
      ghnDistrictId: null,
      ward: '',
      ghnWardCode: null,
    }));
    setAddressError('');
  };

  const onDistrictChange = (districtId: string) => {
    const district = districts.find(item => String(item.districtId) === districtId);
    setWards([]);
    setAddressForm(current => ({
      ...current,
      district: district?.districtName ?? '',
      ghnDistrictId: district?.districtId ?? null,
      ward: '',
      ghnWardCode: null,
    }));
    setAddressError('');
  };

  const onWardChange = (wardCode: string) => {
    const ward = wards.find(item => item.wardCode === wardCode);
    setAddressForm(current => ({
      ...current,
      ward: ward?.wardName ?? '',
      ghnWardCode: ward?.wardCode ?? null,
    }));
    setAddressError('');
  };

  const openAddressForm = (address?: Address) => {
    setAddressError('');
    setEditingAddressId(address?.addressId ?? null);
    setAddressForm(address ? {
      recipientName: address.recipientName,
      phone: address.phone,
      addressLine: address.addressLine,
      ward: address.ward,
      district: address.district,
      province: address.province,
      postalCode: address.postalCode,
      country: address.country,
      ghnProvinceId: address.ghnProvinceId,
      ghnDistrictId: address.ghnDistrictId,
      ghnWardCode: address.ghnWardCode,
      isDefault: address.isDefault,
    } : emptyAddress);
    setShowAddressForm(true);
  };

  const confirmAddressDeletion = (address: Address | null) => {
    setAddressError('');
    setAddressToDelete(address);
  };

  const deleteAddress = async () => {
    if (!addressToDelete || savingAddress || locked.current) return;
    locked.current = true;
    setSavingAddress(true);
    setAddressError('');
    try {
      await checkoutService.deleteAddress(addressToDelete.addressId);
      const remaining = addresses.filter(address => address.addressId !== addressToDelete.addressId);
      const fallback = remaining.find(address => address.isDefault) ?? remaining[0];
      setAddresses(remaining);
      setSelectedAddressId(current => current === addressToDelete.addressId ? fallback?.addressId ?? '' : current);
      setAddressToDelete(null);
      toast.success('Đã xóa địa chỉ giao hàng.');
    } catch (cause) {
      setAddressError(cause instanceof Error ? cause.message : 'Không xóa được địa chỉ giao hàng.');
    } finally {
      locked.current = false;
      setSavingAddress(false);
    }
  };

  const saveAddress = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingAddress || submitting || loadingProvinces || loadingDistricts || loadingWards) return;
    setSavingAddress(true);
    setAddressError('');
    try {
      const address = editingAddressId
        ? await checkoutService.updateAddress(editingAddressId, addressForm)
        : await checkoutService.createAddress(addressForm);
      setAddresses(current => {
        const updated = current.map(item => {
          if (item.addressId === address.addressId) return address;
          return address.isDefault && item.isDefault ? { ...item, isDefault: false } : item;
        });
        return editingAddressId ? updated : [address, ...updated];
      });
      if (!editingAddressId) setSelectedAddressId(address.addressId);
      setShowAddressForm(false);
      if (editingAddressId) toast.success('Đã cập nhật địa chỉ giao hàng.');
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Không lưu được địa chỉ.';
      setAddressError(message);
    } finally {
      setSavingAddress(false);
    }
  };

  const submitOrder = async () => {
    if (locked.current || isShippingQuotePending || savingAddress) return;
    const purchasedSkuIds = items.map(item => item.skuId);
    const payload = { addressId: selectedAddressId, items: items.map(item => ({ skuId: item.skuId, quantity: isBuyNow ? item.quantity : draftQuantities[item.cartItemId] ?? item.quantity })), paymentMethod, shippingMethod };
    const validation = validateCheckoutData({ ...payload, addresses });
    if (validation || !canCheckout) { setError(validation || (isBuyNow ? buyNowError || 'Sản phẩm mua ngay chưa sẵn sàng thanh toán.' : cartError || 'Giỏ hàng chưa sẵn sàng thanh toán.')); return; }
    locked.current = true; setSubmitting(true); setError('');
    const controller = new AbortController(); request.current = controller;
    try {
      const result = await submission.current.submit(payload, controller.signal);
      if (controller.signal.aborted || !alive.current) return;
      if (paymentMethod === 'VIETQR') {
        if (result.orders.length === 0) throw new Error('Không có đơn hàng cần thanh toán.');
        const orderIds = result.orders.map(order => order.orderId).join(',');
        window.location.hash = `#/buyer/checkout/payment?orders=${encodeURIComponent(orderIds)}&skus=${encodeURIComponent(purchasedSkuIds.join(','))}`;
        return;
      }
      let cleared = true;
      if (!isBuyNow) {
        cleared = false;
        try { cleared = await removeItemsBySkuIds(purchasedSkuIds); } catch { /* The real order exists even if cart cleanup fails. */ }
      }
      if (controller.signal.aborted || !alive.current) return;
      toast.success(`Đã tạo đơn ${result.orders.map(order => order.orderCode).join(', ')}.`);
      window.location.hash = `#/buyer/orders${cleared ? '' : '?cartClearFailed=1'}`;
    } catch (cause) {
      if (!controller.signal.aborted && alive.current) {
        const message = cause instanceof Error ? cause.message : 'Không tạo được đơn hàng.';
        setError(message); toast.error(message); locked.current = false; setSubmitting(false);
      }
    }
  };
  return { cart, cartStatus, cartError, canCheckout, reload, items, selectedSkuIds, isBuyNow, buyNowItem, buyNowLoading, buyNowError, addresses, selectedAddressId, setSelectedAddressId, paymentMethod, setPaymentMethod,
    shippingMethod, setShippingMethod, quote, ghnQuote, isCalculatingShipping, isShippingQuotePending, addressForm, showAddressForm, editingAddressId, openAddressForm, setShowAddressForm, provinces, districts, wards,
    loadingProvinces, loadingDistricts, loadingWards, loading, savingAddress, submitting, error, quoteError, addressError,
    addressToDelete, confirmAddressDeletion, deleteAddress,
    onAddressChange, onProvinceChange, onDistrictChange, onWardChange, saveAddress, submitOrder };
}
