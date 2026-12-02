import { useEffect, useState } from 'react';
import { Button, Icon } from '../../../components/common/primitives';
import { formatVnd } from '../../../utils/currency';
import { getCartItems, saveCartItems } from '../services/cart-store';
import type { CartLine } from '../types/checkout-types';

export function BuyerCartPage() {
  const [items, setItems] = useState<CartLine[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      setItems(getCartItems());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể đọc giỏ hàng.');
    }
  }, []);

  const updateItems = (next: CartLine[]) => {
    try {
      saveCartItems(next);
      setItems(next);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không lưu được thay đổi giỏ hàng.');
    }
  };
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  return (
    <main data-ui="buyer-cart-page" className="max-w-[1180px] m-[auto] p-[28px_20px_54px]">
      <div className="mb-5 flex items-end justify-between gap-4 border-b border-[#e2e9e5] pb-4">
        <div>
          <h1 className="m-0 text-[24px] font-bold text-[#17243a]">Giỏ hàng</h1>
          <p className="mb-0 text-[10px] text-[#718096]">Giá và tồn kho sẽ được máy chủ kiểm tra lại khi checkout.</p>
        </div>
        <a href="#/buyer/products" className="text-[10px] font-bold text-[#16835d]">Tiếp tục mua sắm</a>
      </div>
      {error && <p role="alert" className="text-[11px] text-[#c93640]">{error}</p>}
      {items.length === 0 ? (
        <section className="rounded-lg border border-[#e2e9e5] bg-white p-10 text-center">
          <p className="text-[12px] text-[#718096]">Giỏ hàng đang trống.</p>
          <a href="#/buyer/products" className="text-[10px] font-bold text-[#16835d]">Khám phá sản phẩm</a>
        </section>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)_300px] items-start gap-4">
          <section className="flex flex-col gap-3">
            {items.map(item => (
              <article key={item.skuId} className="flex items-center gap-4 rounded-lg border border-[#e2e9e5] bg-white p-4">
                {item.imageUrl
                  ? <img src={item.imageUrl} alt="" className="h-16 w-16 rounded object-cover" />
                  : <span className="grid h-16 w-16 place-items-center rounded bg-[#edf8f3] text-[#16835d]"><Icon name="box" /></span>}
                <div className="min-w-0 flex-1">
                  <strong className="block text-[11px] text-[#26344a]">{item.productName}</strong>
                  <small className="text-[9px] text-[#718096]">{item.sellerName} · {item.skuCode}</small>
                  <p className="mb-0 text-[10px] font-bold text-[#16835d]">{formatVnd(item.unitPrice)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" aria-label="Giảm số lượng" className="h-7 w-7 rounded border border-[#dce5e1] bg-white" onClick={() => updateItems(items.map(line => line.skuId === item.skuId ? { ...line, quantity: Math.max(1, line.quantity - 1) } : line))}>−</button>
                  <span className="min-w-5 text-center text-[10px]">{item.quantity}</span>
                  <button type="button" aria-label="Tăng số lượng" className="h-7 w-7 rounded border border-[#dce5e1] bg-white" onClick={() => updateItems(items.map(line => line.skuId === item.skuId ? { ...line, quantity: Math.min(99, line.quantity + 1) } : line))}>+</button>
                </div>
                <button type="button" aria-label={`Xóa ${item.productName}`} className="text-[#a23b43]" onClick={() => updateItems(items.filter(line => line.skuId !== item.skuId))}><Icon name="x" size={14} /></button>
              </article>
            ))}
          </section>
          <aside className="rounded-lg border border-[#e2e9e5] bg-white p-5">
            <h2 className="mt-0 text-[14px] text-[#26344a]">Tóm tắt</h2>
            <div className="flex justify-between text-[10px] text-[#718096]"><span>Tạm tính</span><strong className="text-[#26344a]">{formatVnd(subtotal)}</strong></div>
            <p className="my-3 text-[9px] text-[#718096]">Phí ship được tính theo số người bán sau khi chọn địa chỉ ở bước checkout.</p>
            <a href="#/buyer/checkout" className="block rounded bg-[#16835d] px-4 py-3 text-center text-[10px] font-bold text-white">Tiến hành checkout</a>
          </aside>
        </div>
      )}
    </main>
  );
}
