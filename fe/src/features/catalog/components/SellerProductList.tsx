import { Pagination } from '../../../components/ui/Pagination';
import { AdminWorkspaceHeader } from '../../../components/shared/AdminWorkspaceHeader';
import { useState } from 'react';
import { EmptyState } from '../../../components/ui/EmptyState';
import { useSellerProducts } from '../hooks/use-seller-products';
import { sellerProductService } from '../services/seller-product-service';
import type { SellerProduct } from '../types/seller-product-types';
import { SellerProductRow } from './SellerProductRow';
import { SellerProductDeleteModal } from './SellerProductDeleteModal';

export interface SellerProductListProps { canCreate: boolean }

const statusFilters = [
  { value: 'ALL', label: 'Tất cả trạng thái' },
  { value: 'ACTIVE', label: 'Đang bán' },
  { value: 'DRAFT', label: 'Bản nháp' },
  { value: 'INACTIVE', label: 'Đã ẩn' },
];

export function SellerProductList({ canCreate }: SellerProductListProps) {
  const { query, setQuery, data, loading, error, retry } = useSellerProducts();
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<SellerProduct | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);

  const showFeedback = (message: string, tone: 'success' | 'error') => {
    setFeedback({ message, tone });
    setTimeout(() => setFeedback(null), 4000);
  };

  const handleToggle = async (product: SellerProduct) => {
    const nextStatus = product.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    setTogglingId(product.productId);
    try {
      await sellerProductService.updateStatus(product.productId, nextStatus);
      showFeedback(
        nextStatus === 'ACTIVE' ? `Đã mở bán lại "${product.productName}".` : `Đã ẩn "${product.productName}".`,
        'success'
      );
      retry();
    } catch (err) {
      showFeedback(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái.', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteCandidate) return;
    setDeleting(true);
    try {
      await sellerProductService.delete(deleteCandidate.productId);
      showFeedback(`Đã xóa sản phẩm "${deleteCandidate.productName}".`, 'success');
      setDeleteCandidate(null);
      retry();
    } catch (err) {
      showFeedback(err instanceof Error ? err.message : 'Không thể xóa sản phẩm.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <AdminWorkspaceHeader section="Vận hành bán hàng" title="Sản phẩm của tôi" description="Quản lý sản phẩm, cập nhật giá và trạng thái đăng bán.">
        {canCreate && (
          <a
            href="#/seller/products/create"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-800 transition-colors"
          >
            <span>+</span> Đăng sản phẩm mới
          </a>
        )}
      </AdminWorkspaceHeader>

      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 text-xs font-medium animate-in fade-in duration-150 ${
            feedback.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span>{feedback.message}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-sm font-bold opacity-70 hover:opacity-100">
            ×
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
        <div className="relative w-full min-w-0 flex-1 sm:min-w-56">
          <input
            aria-label="Tìm sản phẩm"
            value={query.q}
            maxLength={100}
            onChange={e => setQuery({ ...query, page: 1, q: e.target.value })}
            placeholder="Tìm theo tên sản phẩm hoặc mã…"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-800 outline-none focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600"
          />
          {query.q && (
            <button
              type="button"
              onClick={() => setQuery({ ...query, page: 1, q: '' })}
              className="absolute right-2.5 top-2 text-xs text-slate-400 hover:text-slate-600"
            >
              ✕
            </button>
          )}
        </div>

        <select
          aria-label="Lọc trạng thái"
          value={query.status}
          onChange={e => setQuery({ ...query, page: 1, status: e.target.value })}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 outline-none focus:border-emerald-600 cursor-pointer"
        >
          {statusFilters.map(f => (
            <option key={f.value} value={f.value}>{f.label}</option>
          ))}
        </select>

      </div>

      {loading ? (
        <div role="status" className="rounded-xl border border-slate-200/80 bg-white p-12 text-center text-xs text-slate-500 shadow-xs">
          <div className="inline-block h-6 w-6 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent mb-2" />
          <p>Đang tải danh sách sản phẩm từ cơ sở dữ liệu…</p>
        </div>
      ) : error ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-xs text-rose-700">
          <p className="font-semibold">{error}</p>
          <button onClick={retry} className="mt-2 text-xs font-bold underline cursor-pointer">
            Thử tải lại
          </button>
        </div>
      ) : !data?.items.length ? (
        <EmptyState
          message="Chưa có sản phẩm"
          description={query.q || query.status !== 'ALL' ? 'Không tìm thấy sản phẩm khớp với bộ lọc.' : 'Hãy đăng sản phẩm đầu tiên để bắt đầu bán hàng.'}
          actionLabel={canCreate ? '+ Đăng sản phẩm ngay' : undefined}
          onAction={canCreate ? () => { window.location.hash = '#/seller/products/create'; } : undefined}
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200/80 bg-white shadow-xs">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead className="bg-slate-50/80 text-xs font-medium text-slate-600 border-b border-slate-100">
                <tr>
                  <th className="p-4">Sản phẩm</th>
                  <th className="p-4">Giá niêm yết</th>
                  <th className="p-4">Tồn kho</th>
                  <th className="p-4">Trạng thái</th>
                  <th className="p-4 text-left">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map(product => (
                  <SellerProductRow
                    key={product.productId}
                    product={product}
                    toggling={togglingId === product.productId}
                    onToggleStatus={handleToggle}
                    onRequestDelete={p => setDeleteCandidate(p)}
                  />
                ))}
              </tbody>
            </table>
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 pt-1">
            <span>
              Tổng cộng <b>{data.totalItems}</b> sản phẩm · Trang <b>{data.page}</b> / <b>{data.totalPages || 1}</b>
            </span>
            <Pagination page={data.page} totalPages={data.totalPages} onPageChange={page => setQuery({ ...query, page })} />
          </footer>
        </>
      )}

      <SellerProductDeleteModal
        product={deleteCandidate}
        deleting={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteCandidate(null)}
      />
    </div>
  );
}
