import { useEffect, useRef, useState } from 'react';
import { catalogService } from '../../catalog/services/catalog-service';
import type { ProductDetailResponse } from '../../catalog/types/catalog-types';
import { useCart } from '../../commerce/hooks/use-cart';
import { useCartActions } from '../../commerce/hooks/use-cart-actions';
import { formatVnd } from '../../../utils/currency';
import type { AiProduct } from '../types/buyer-ai-types';
import { aiCartOptions } from '../services/ai-cart';

export function AiCartAction({ product, requestedQuantity, completedQuantity, onAdded, onOpenCart }: { product: AiProduct; requestedQuantity?: number; completedQuantity?: number; onAdded: (quantity: number) => void; onOpenCart: () => void }) {
  const [preparing, setPreparing] = useState(requestedQuantity !== undefined);
  if (!['FIXED_PRICE', 'BOTH'].includes(product.listingType)) return null;
  if (completedQuantity) return <CartReceipt quantity={completedQuantity} onOpenCart={onOpenCart} />;
  return preparing ? <CartConfirmation product={product} requestedQuantity={requestedQuantity ?? 1} onAdded={onAdded} onOpenCart={onOpenCart} />
    : <button type="button" onClick={() => setPreparing(true)} className="w-full rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100">Thêm vào giỏ</button>;
}

function CartReceipt({ quantity, onOpenCart }: { quantity: number; onOpenCart: () => void }) {
  return <div role="status" className="space-y-2 text-xs text-emerald-800"><p>Đã thêm {quantity} sản phẩm vào giỏ.</p><button type="button" onClick={onOpenCart} className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 font-semibold text-emerald-800 shadow-sm transition-colors duration-150 hover:border-emerald-700 hover:bg-emerald-700 hover:text-white active:bg-emerald-900 active:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600">Mở giỏ hàng →</button></div>;
}

function CartConfirmation({ product, requestedQuantity, onAdded, onOpenCart }: { product: AiProduct; requestedQuantity: number; onAdded: (quantity: number) => void; onOpenCart: () => void }) {
  const cart = useCart();
  const { addItem } = useCartActions();
  const [detail, setDetail] = useState<ProductDetailResponse>();
  const [skuId, setSkuId] = useState('');
  const [quantity, setQuantity] = useState(String(requestedQuantity));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [revision, setRevision] = useState(0);
  const locked = useRef(false), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    const abort = new AbortController();
    const bounded = AbortSignal.any([abort.signal, AbortSignal.timeout(10000)]);
    setLoading(true); setError(''); setDetail(undefined); setSkuId('');
    void catalogService.getProductDetail(product.productId, bounded)
      .then(({ data }) => {
        if (abort.signal.aborted) return;
        const options = aiCartOptions(data, product.productId);
        setDetail(data); if (options.length === 1) setSkuId(options[0].skuId);
      }).catch(failure => { if (!abort.signal.aborted) setError(bounded.aborted ? 'Kiểm tra sản phẩm quá lâu. Vui lòng thử lại.' : failure instanceof Error ? failure.message : 'Chưa tải được biến thể sản phẩm.'); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [product.productId, revision]);
  const options = detail ? aiCartOptions(detail, product.productId) : [];
  const selected = options.find(s => s.skuId === skuId);
  const inCart = cart.cart?.items.find(item => item.skuId === skuId)?.quantity ?? 0;
  const maximum = Math.max(0, Math.min(99, (selected?.availableQuantity ?? 0) - inCart));
  const amount = Number(quantity);
  const valid = Number.isInteger(amount) && amount >= 1 && amount <= maximum;
  const submit = async () => {
    if (locked.current || loading || !selected || !valid || cart.status !== 'ready' || cart.isRefreshing || cart.isMutating) return;
    locked.current = true; setAdding(true); setError('');
    try {
      const success = await addItem(selected.skuId, amount);
      if (success) onAdded(amount);
      if (mounted.current) { if (success) setAdded(true); else setError('Chưa thêm được vào giỏ. Kiểm tra lỗi giỏ hàng hoặc tải lại sản phẩm trước khi thử tiếp.'); }
    } catch { if (mounted.current) setError('Chưa xác nhận được kết quả thêm giỏ. Hãy kiểm tra giỏ hàng trước khi thử lại.'); }
    finally { locked.current = false; if (mounted.current) setAdding(false); }
  };
  if (added) return <CartReceipt quantity={amount} onOpenCart={onOpenCart} />;
  return <div className="space-y-2 rounded-lg bg-emerald-50/60 p-2 text-xs text-slate-700">
    <p className="font-semibold">Kiểm tra trước khi thêm giỏ</p>
    {loading && <p role="status">Đang kiểm tra giá, biến thể và tồn kho…</p>}
    {!!options.length && <>
      <label className="block">Biến thể<select aria-label={`Biến thể ${product.name}`} disabled={adding} value={skuId} onChange={event => setSkuId(event.target.value)} className="mt-1 w-full rounded-lg border border-emerald-200 bg-white p-2">
        <option value="">Chọn biến thể</option>{options.map(s => <option key={s.skuId} value={s.skuId}>{s.variantName || 'Tiêu chuẩn'} · {formatVnd(String(s.price))}</option>)}
      </select></label>
      <label className="block">Số lượng thêm<input aria-label={`Số lượng thêm ${product.name}`} type="number" min={1} max={maximum || 99} step={1} disabled={adding} value={quantity} onChange={event => setQuantity(event.target.value)} className="mt-1 w-full rounded-lg border border-emerald-200 bg-white p-2" /></label>
      {selected && <p>Đơn giá: {formatVnd(String(selected.price))} · Có thể thêm: {maximum}</p>}
      {selected && !valid && <p className="text-amber-800">{maximum ? `Nhập số lượng từ 1 đến ${maximum}; không vượt quá tồn kho.` : 'Số lượng trong giỏ đã đạt tồn kho hiện tại.'}</p>}
      <button type="button" disabled={loading || adding || !valid || !selected || cart.status !== 'ready' || cart.isRefreshing || cart.isMutating} onClick={() => void submit()} className="w-full rounded-lg bg-emerald-700 px-3 py-2 font-semibold text-white disabled:opacity-40">{adding ? 'Đang thêm…' : 'Xác nhận thêm vào giỏ'}</button>
    </>}
    {!loading && detail && !options.length && <p role="status">Hiện không còn biến thể khả dụng để thêm giỏ.</p>}
    {!!error && <p role="alert" className="text-red-700">{error}</p>}
    {cart.error && <p role="alert" className="text-red-700">{cart.error}</p>}
    {!loading && !adding && <button type="button" onClick={() => { setRevision(v => v + 1); if (cart.status !== 'ready') void cart.reload(); }} className="font-semibold text-emerald-800 underline">Kiểm tra lại</button>}
  </div>;
}
