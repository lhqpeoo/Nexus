import { useEffect, useRef, useState } from 'react';
import { formatVnd } from '../../../utils/currency';
import { navigateToPath } from '../../../components/ui/RouterShim';
import type { BuyerAiState } from '../hooks/use-buyer-ai';
import type { AiProduct } from '../types/buyer-ai-types';
import { AiCartAction } from './AiCartAction';
import { aiNavigation, aiPages } from '../services/ai-navigation';

const suggestions = ['Tìm đồng hồ dưới 5 triệu', 'Gợi ý túi xách còn hàng', 'Thanh toán VietQR thế nào?', 'Làm sao tham gia đấu giá?'];
function ProductCard({ product, onOpen, onOpenCart, requestedQuantity, completedQuantity, onAdded }: { product: AiProduct; onOpen: () => void; onOpenCart: () => void; requestedQuantity?: number; completedQuantity?: number; onAdded: (quantity: number) => void }) {
  const [imageFailed, setImageFailed] = useState(false);
  return <article className="min-w-0 rounded-xl border border-emerald-100 bg-white p-2"><a href={product.href} onClick={event => { event.preventDefault(); navigateToPath(product.href); onOpen(); }}
    className="flex min-w-0 items-start gap-3 rounded-xl border border-emerald-100 bg-white p-3 text-left transition hover:border-emerald-400 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-emerald-600">
    <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg border border-slate-100 bg-slate-50 text-xs text-slate-400">
      {product.imageUrl && !imageFailed ? <img src={product.imageUrl} alt="" className="size-full object-contain" loading="lazy" onError={() => setImageFailed(true)} /> : 'NEXUS'}
    </div>
    <div className="min-w-0"><p className="line-clamp-2 text-xs font-semibold leading-5 text-slate-800">{product.name}</p>
      <p className="mt-1 text-xs font-bold text-emerald-800">{formatVnd(product.price)}</p>
      <p className="mt-1 text-[11px] text-slate-500">{product.listingType === 'AUCTION' ? 'Đấu giá · Giá niêm yết' : 'Có hàng'} · {product.category}</p>
      <span className="mt-1 block text-[11px] font-semibold text-emerald-700">Xem sản phẩm →</span>
    </div>
  </a><div className="mt-2"><AiCartAction product={product} requestedQuantity={requestedQuantity} completedQuantity={completedQuantity} onAdded={onAdded} onOpenCart={onOpenCart} /></div></article>;
}

export function BuyerAiPanel({ state, active, onOpenProduct }: { state: BuyerAiState; active: boolean; onOpenProduct: () => void }) {
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (active) end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [active, state.messages.length, state.busy, state.error]);
  const ready = state.available === true && !state.checking && !state.statusError;
  const openPage = (href: string) => { navigateToPath(href); onOpenProduct(); };
  useEffect(() => { if (active && ready && !state.busy) input.current?.focus(); }, [active, ready, state.busy]);
  return <section aria-label="Trợ lý AI mua sắm" className="flex min-h-0 flex-1 flex-col bg-[#f6faf8] [&_button:enabled]:cursor-pointer [&_button:disabled]:cursor-not-allowed">
    <div className="flex shrink-0 items-center justify-between gap-3 border-b border-emerald-100 bg-white px-4 py-2">
      <p className="text-xs text-slate-600">✦ Tư vấn sản phẩm &amp; hướng dẫn NEXUS</p>
      <button type="button" disabled={state.busy || !state.messages.length} onClick={state.reset} className="shrink-0 rounded-lg px-2 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-40">Cuộc trò chuyện mới</button>
    </div>
    <nav aria-label="Mở trang từ trợ lý AI" className="flex shrink-0 flex-wrap gap-2 border-b border-emerald-100 bg-white px-4 py-2">
      {Object.values(aiPages).map(page => <a key={page.href} href={page.href} onClick={event => { event.preventDefault(); openPage(page.href); }} className="rounded-lg border border-emerald-100 px-2 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50">{page.label} ↗</a>)}
    </nav>
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      {!state.messages.length && <div className="mx-auto max-w-lg py-3">
        <span aria-hidden="true" className="mb-3 grid size-11 place-items-center rounded-2xl bg-emerald-100 text-2xl text-emerald-700">✦</span>
        <h2 className="text-lg font-semibold text-slate-900">Bạn đang tìm món gì?</h2>
        <p className="mt-2 text-sm leading-6 text-slate-500">Mình giúp bạn tìm sản phẩm, chuẩn bị thêm giỏ và mở các trang mua sắm. Bạn kiểm tra rồi bấm xác nhận khi thêm giỏ nhé.</p>
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">{suggestions.map(text => <button key={text} type="button" disabled={!ready || state.busy} onClick={() => state.send(text)}
          className="rounded-xl border border-emerald-100 bg-white px-3 py-2.5 text-left text-xs leading-5 text-emerald-800 transition hover:border-emerald-400 hover:bg-emerald-50 disabled:opacity-40">{text} ↗</button>)}</div>
      </div>}
      <ol aria-label="Lịch sử trò chuyện AI" className="mx-auto max-w-2xl space-y-4">{state.messages.map(message => <li key={message.id} className={message.role === 'user' ? 'ml-auto max-w-[88%]' : 'max-w-full'}>
        <p className={`mb-1 text-[11px] font-semibold ${message.role === 'user' ? 'text-right text-slate-400' : 'text-emerald-700'}`}>{message.role === 'user' ? 'Bạn' : '✦ Trợ lý AI'}</p>
        <div className={`whitespace-pre-wrap break-words rounded-2xl px-4 py-3 text-sm leading-6 ${message.role === 'user' ? 'rounded-tr-sm bg-emerald-700 text-white' : 'rounded-tl-sm border border-emerald-100 bg-white text-slate-700'}`}>{message.text}</div>
        {!!message.products?.length && <div className="mt-2 grid gap-2 sm:grid-cols-2">{message.products.map(product => {
          const action = message.actions?.find(a => a.type === 'ADD_TO_CART' && a.productId === product.productId);
          const resultKey = `${message.id}:${product.productId}`;
          return <ProductCard key={product.productId} product={product} onOpen={onOpenProduct} onOpenCart={() => openPage(aiPages.CART.href)} requestedQuantity={action?.type === 'ADD_TO_CART' ? action.quantity : undefined}
            completedQuantity={state.cartResults?.[resultKey]} onAdded={quantity => state.markCartResult?.(resultKey, quantity)} />;
        })}</div>}
        {!!message.auctions?.length && <div className="mt-2 grid gap-2 sm:grid-cols-2">{message.auctions.map(auction => <a key={auction.auctionId} href={auction.href} onClick={event => { event.preventDefault(); openPage(auction.href); }} className="min-w-0 rounded-xl border border-emerald-100 bg-white p-3 text-xs text-slate-700 hover:border-emerald-400">
          <p className="font-semibold">{auction.name}</p><p className="mt-1 text-slate-500">{auction.code} · {{ACTIVE:'Đang diễn ra',SCHEDULED:'Sắp diễn ra',ENDED:'Đã kết thúc',SETTLED:'Đã chốt'}[auction.status] ?? auction.status}</p>
          <p className="mt-2 font-semibold text-emerald-800">Giá hiện tại: {formatVnd(auction.currentPrice)}</p><p className="mt-1 font-semibold text-emerald-700">Mở phiên đấu giá →</p>
        </a>)}</div>}
        {!!message.actions?.length && <div className="mt-2 flex flex-wrap gap-2">{message.actions.map((action, index) => {
          const navigation = aiNavigation(action, message.products ?? [], message.auctions ?? []);
          return navigation ? <a key={index} href={navigation.href} onClick={event => { event.preventDefault(); openPage(navigation.href); }} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800">{navigation.label} →</a> : null;
        })}</div>}
      </li>)}</ol>
      {state.busy && <p role="status" className="mx-auto mt-4 max-w-2xl text-xs text-emerald-700">✦ Đang tìm thông tin và soạn câu trả lời…</p>}
      {state.error && <div role="alert" className="mx-auto mt-3 flex max-w-2xl flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"><p>{state.error}</p><button onClick={state.retry} disabled={state.busy} className="rounded-lg px-2 py-1.5 font-semibold underline">Thử lại</button></div>}
      <div ref={end} />
    </div>
    <form className="shrink-0 space-y-2 border-t border-emerald-100 bg-white p-3" onSubmit={event => { event.preventDefault(); state.send(); }}>
      {state.checking && <p role="status" className="text-xs text-slate-500">Đang kết nối trợ lý AI…</p>}
      {state.statusError && <p role="alert" className="text-xs text-amber-800">{state.statusError} <button type="button" onClick={state.checkStatus} className="font-semibold underline">Kết nối lại</button></p>}
      {state.available === false && !state.statusError && <p role="status" className="text-xs text-amber-800">Trợ lý AI chưa sẵn sàng. Vui lòng thử lại sau. <button type="button" onClick={state.checkStatus} className="font-semibold underline">Thử lại</button></p>}
      <div className="flex items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 focus-within:border-emerald-500">
        <textarea ref={input} aria-label="Câu hỏi cho trợ lý AI" rows={2} maxLength={1200} value={state.draft} onChange={event => state.setDraft(event.target.value)} disabled={!ready || state.busy}
          onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); state.send(); } }}
          placeholder="Ví dụ: Mình muốn mua đồng hồ dưới 5 triệu…" className="min-w-0 flex-1 resize-none bg-transparent px-1 py-1 text-sm leading-5 text-slate-800 outline-none placeholder:text-slate-400 disabled:opacity-50" />
        {state.busy ? <button type="button" onClick={state.stop} className="inline-flex min-h-10 min-w-18 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 shadow-sm transition-colors duration-150 hover:border-rose-700 hover:bg-rose-700 hover:text-white active:bg-rose-900 active:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600">Dừng</button>
          : <button type="submit" disabled={!ready || !state.draft.trim()} aria-label="Gửi câu hỏi AI" className="min-h-10 cursor-pointer rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:cursor-not-allowed disabled:opacity-40">Gửi ↑</button>}
      </div>
      <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400"><p>AI có thể nhầm lẫn. Kiểm tra giá và tồn kho ở trang sản phẩm trước khi mua.</p><span className="shrink-0">{state.draft.length}/1200</span></div>
    </form>
  </section>;
}
