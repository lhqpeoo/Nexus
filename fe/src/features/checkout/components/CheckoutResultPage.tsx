import { useEffect, useRef } from 'react';
import { useCart } from '../../commerce/hooks/use-cart';

export function CheckoutResultPage() {
  const { reload } = useCart();
  const cartReloadStarted = useRef(false);

  useEffect(() => {
    if (cartReloadStarted.current) return;
    cartReloadStarted.current = true;
    void reload();
  }, [reload]);

  return (
    <main data-ui="checkout-result-page" className="mx-auto max-w-[780px] p-[50px_20px]">
      <section className="rounded-xl border border-[#e2e9e5] bg-white p-8 text-center shadow-sm">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-[#e8f7f0] text-2xl text-[#16835d]">
          ✓
        </span>
        <h1 className="mb-2 mt-4 text-[22px] text-[#17243a]">Thanh toán thành công</h1>
        <p className="mx-auto max-w-[520px] text-[10px] leading-6 text-[#718096]">
          Thanh toán đã được xác nhận. Cảm ơn bạn đã mua sắm tại NEXUS.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <a href="#/buyer/orders" className="rounded border border-[#dfe5ed] px-4 py-2 text-[9px] font-bold text-[#536178]">Đơn hàng của tôi</a>
          <a href="#/buyer" className="rounded bg-[#16835d] px-4 py-2 text-[9px] font-bold text-white">Tiếp tục mua sắm</a>
        </div>
      </section>
    </main>
  );
}
