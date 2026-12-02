import { AdminWorkspaceHeader } from '../../../components/shared/AdminWorkspaceHeader';
import { useState, type KeyboardEvent } from 'react';
import { useDebounce } from '../../../hooks/use-debounce';
import { Link, useNavigate, useParams } from '../../../components/ui/RouterShim';
import { SellerAuctionFields } from './SellerAuctionFields';
import { useSellerAuctionForm } from '../hooks/use-seller-auction-form';

export interface SellerAuctionFormProps { mode?: 'create' | 'edit' }
const formatMoney = (value: string) => /^\d{1,12}$/.test(value.trim()) ? `${BigInt(value.trim()).toLocaleString('vi-VN')} ₫` : '—';
const formatDate = (value: string) => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : 'Chưa chọn';
};

export function SellerAuctionForm({ mode = 'create' }: SellerAuctionFormProps) {
  const navigate = useNavigate();
  const { id } = useParams<{ id?: string }>();
  const state = useSellerAuctionForm(mode === 'edit' && !!id, id, () => navigate('/seller/auctions'));
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const settledSearch = useDebounce(state.search);
  const product = state.options?.items.find(item => item.productId === state.form.product_id);
  const sku = product?.skus.find(item => item.skuId === state.form.sku_id);
  const statusLabel = { DRAFT: 'Bản nháp', SCHEDULED: 'Lên lịch' }[state.form.status];
  const unavailable = state.loading || (!state.isEdit && !state.options?.items.length);
  const finding = state.loading || state.search !== settledSearch;
  const items = finding ? [] : state.options?.items ?? [];
  function choose(productId: string) {
    state.update('product_id', productId);
    setText(null); setOpen(false); setActive(-1);
  }
  function move(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') { event.preventDefault(); setOpen(false); return; }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (open && active >= 0 && items[active]) choose(items[active].productId);
      else setOpen(true);
    }
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault(); setOpen(true);
    const direction = event.key === 'ArrowDown' ? 1 : -1;
    const next = !items.length ? -1 : active < 0 ? (direction === 1 ? 0 : items.length - 1) : (active + direction + items.length) % items.length;
    setActive(next);
    document.getElementById('auction-product-' + next)?.scrollIntoView({ block: 'nearest' });
  }
  const pagination = (state.options?.totalPages ?? 0) > 1 && <nav aria-label="Trang sản phẩm để chọn" className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-3 text-xs text-slate-500">
    <span>Trang sản phẩm {state.page} / {state.options?.totalPages}</span><div className="flex gap-2">
      <button type="button" disabled={state.loading || state.pending || state.page <= 1} onClick={() => state.setPage(p => p - 1)} className="rounded-lg border border-slate-200 px-3 py-2 font-medium hover:bg-slate-50 disabled:opacity-40">Trước</button>
      <button type="button" disabled={state.loading || state.pending || state.page >= (state.options?.totalPages ?? 1)} onClick={() => state.setPage(p => p + 1)} className="rounded-lg border border-slate-200 px-3 py-2 font-medium hover:bg-slate-50 disabled:opacity-40">Sau</button>
    </div>
  </nav>;
  const picker = <div className="relative min-w-0" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
    <label htmlFor="product_id" className="text-sm font-medium">Sản phẩm <span className="text-red-600">*</span></label>
    <div className="relative mt-2">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="pointer-events-none absolute left-3.5 top-3.5 size-5 text-slate-400"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg>
      <input id="product_id" role="combobox" aria-required="true" aria-autocomplete="list" aria-expanded={open && !state.pending} aria-controls="auction-products" aria-activedescendant={open && items[active] ? 'auction-product-' + active : undefined} aria-invalid={!!state.fields.product_id} aria-describedby={state.fields.product_id ? 'product_id-error' : undefined} autoComplete="off" disabled={state.pending} value={text ?? product?.productName ?? ''} placeholder="Tìm và chọn sản phẩm..." onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onKeyDown={move} onChange={e => { setText(e.target.value); setActive(-1); setOpen(true); state.update('product_id', ''); state.setSearch(e.target.value); }} className="min-h-12 w-full rounded-xl border border-slate-200 bg-slate-50/60 py-3 pl-11 pr-9 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:ring-3 focus:ring-emerald-600/10 aria-invalid:border-red-400 disabled:opacity-60"/>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400"><path d="m6 9 6 6 6-6"/></svg>
    </div>
    {state.fields.product_id && <p id="product_id-error" className="mt-2 text-xs text-red-700">{state.fields.product_id}</p>}
    {open && !state.pending && <div className="absolute left-0 right-0 z-30 mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
      <div id="auction-products" role="listbox" aria-label="Sản phẩm đủ điều kiện" aria-busy={finding} className="max-h-60 overflow-y-auto p-1.5">
        {items.map((item, index) => <button id={'auction-product-' + index} key={item.productId} type="button" role="option" aria-selected={item.productId === state.form.product_id} tabIndex={-1} onMouseDown={e => e.preventDefault()} onClick={() => choose(item.productId)} className={'flex w-full items-center justify-between gap-3 rounded-lg px-3 py-3 text-left text-sm transition hover:bg-emerald-50 ' + (active === index || item.productId === state.form.product_id ? 'bg-emerald-50 text-emerald-800' : 'text-slate-700')}><span className="break-words">{item.productName}</span>{item.productId === state.form.product_id && <span aria-hidden="true">✓</span>}</button>)}
      </div>
      {finding ? <p role="status" className="px-4 py-5 text-sm text-slate-500">Đang tìm sản phẩm...</p> : !items.length && <div role="status" className="px-4 py-5 text-sm text-slate-500"><p className="font-medium">{state.error ? 'Chưa tải được sản phẩm.' : 'No Data'}</p><p className="mt-1 text-xs leading-5">{state.search ? 'Không tìm thấy sản phẩm phù hợp. Thử tên khác.' : 'Chưa có sản phẩm đủ điều kiện đấu giá.'}</p></div>}
      {pagination}
    </div>}
  </div>;
  return <section className="mx-auto max-w-6xl space-y-6 text-slate-800">
    <AdminWorkspaceHeader section="Đấu giá" title={state.isEdit ? "Chỉnh sửa phiên đấu giá" : "Tạo phiên đấu giá"} description="Chọn sản phẩm, thiết lập giá và thời gian cho phiên.">
      <Link to="/seller/auctions" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium transition hover:border-emerald-200 hover:text-emerald-700"><span aria-hidden="true">←</span> Quay lại danh sách</Link>
    </AdminWorkspaceHeader>
    {state.error && <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><p>{state.error}</p><button type="button" disabled={state.pending || state.loading} onClick={state.retry} className="font-semibold underline disabled:opacity-50">Tải lại dữ liệu</button></div>}
    <form noValidate aria-busy={state.pending || state.loading} onSubmit={e => { e.preventDefault(); void state.submit(); }} className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px] xl:gap-8">
      <div className="min-w-0">
        {state.isEdit && state.loading ? <p role="status" className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">Đang tải phiên đấu giá...</p> : <SellerAuctionFields form={state.form} errors={state.fields} options={state.options} isEdit={state.isEdit} disabled={state.pending} productPicker={picker} onChange={state.update}/>}
        {Object.keys(state.fields).length > 0 && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">Vui lòng kiểm tra các trường được đánh dấu trước khi lưu.</p>}
      </div>
      <aside aria-label="Tóm tắt phiên đấu giá" className="space-y-4 lg:sticky lg:top-6">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-emerald-100 bg-emerald-50/70 px-6 py-5"><p className="text-xs font-semibold uppercase tracking-widest text-emerald-700">Tổng quan</p><h2 className="mt-1 text-lg font-semibold text-slate-900">Phiên đấu giá của bạn</h2></div>
          <div className="space-y-5 p-6">
            <div><span className="inline-flex rounded-full border border-emerald-100 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">{statusLabel}</span><p className="mt-3 break-words text-base font-semibold text-slate-900">{product?.productName ?? (state.isEdit ? 'Sản phẩm của phiên hiện tại' : 'Chưa chọn sản phẩm')}</p>{sku && <p className="mt-1 break-words text-xs leading-5 text-slate-500">{sku.label === sku.skuCode ? 'Tiêu chuẩn' : sku.label} · Còn {sku.availableQuantity}</p>}</div>
            <div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">Giá khởi điểm</p><p className="mt-1 break-words text-2xl font-semibold tracking-tight text-emerald-700">{formatMoney(state.form.starting_price)}</p></div>
            <dl className="space-y-3 text-sm"><div className="flex justify-between gap-3"><dt className="text-slate-500">Bước giá</dt><dd className="break-words text-right font-medium">{formatMoney(state.form.bid_increment)}</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-500">Giá bảo lưu</dt><dd className="break-words text-right font-medium">{state.form.reserve_price ? formatMoney(state.form.reserve_price) : 'Không đặt'}</dd></div></dl>
            <dl className="space-y-4 border-t border-slate-100 pt-5 text-sm"><div><dt className="text-xs text-slate-500">Bắt đầu</dt><dd className="mt-1 font-medium">{formatDate(state.form.start_at)}</dd></div><div><dt className="text-xs text-slate-500">Kết thúc</dt><dd className="mt-1 font-medium">{formatDate(state.form.end_at)}</dd></div></dl>
            <div className="space-y-2 border-t border-slate-100 pt-5"><button type="submit" disabled={state.pending || unavailable || !!state.error} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">{state.pending && <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-white/30 border-t-white"/>}{state.pending ? 'Đang lưu...' : state.isEdit ? 'Lưu thay đổi' : 'Tạo phiên đấu giá'}</button><button type="button" disabled={state.pending} onClick={() => navigate('/seller/auctions')} className="min-h-11 w-full rounded-xl px-4 py-2.5 text-sm font-medium text-slate-500 transition hover:bg-slate-50 hover:text-slate-800 disabled:opacity-50">Hủy bỏ</button></div>
          </div>
        </div>
        <p className="px-2 text-xs leading-5 text-slate-400">{state.form.status === 'DRAFT' ? 'Bản nháp chỉ được lưu để chỉnh sửa, chưa mở cho người mua đặt giá.' : 'Kiểm tra thông tin trước khi lưu. Phiên lên lịch sẽ tự mở vào thời gian đã chọn.'}</p>
      </aside>
    </form>
  </section>;
}
