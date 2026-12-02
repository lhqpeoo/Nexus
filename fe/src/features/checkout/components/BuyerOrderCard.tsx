import type { ReactNode } from 'react';
import type { Order } from '../types/checkout-types';
import { formatVnd } from '../../../utils/currency';
import { RatingPhotoGallery } from '../../iam/components/RatingPhotoGallery';
import { BuyerOrderCopyButton } from './BuyerOrderCopyButton';
import { BuyerOrderProductRow } from './BuyerOrderProductRow';
import { getBuyerOrderStatus, getOrderStatusPresentation, formatOrderDate } from '../types/buyer-order-presentation';
export interface BuyerOrderCardProps { order: Order; onView: () => void; actions?: ReactNode; showRating?: boolean }
export function BuyerOrderCard({ order, onView, actions, showRating }: BuyerOrderCardProps) {
  const status = getOrderStatusPresentation(getBuyerOrderStatus(order)), orderItems = order.items ?? [];

  return (
              <article className="relative isolate overflow-hidden rounded-lg border border-[#e5ebf1] bg-white shadow-[0_3px_12px_rgba(27,48,74,0.045)] transition-colors hover:border-emerald-300">
                <button
                  type="button"
                  onClick={onView}
                  aria-label={`Xem chi tiết đơn ${order.orderCode}`}
                  className="absolute inset-0 z-10 cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600"
                />
                <header className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[9px]">
                    <div className="flex items-center gap-1.5">
                      <strong className="text-[#35445a]">{order.orderCode}</strong>
                      <BuyerOrderCopyButton value={order.orderCode} label="mã đơn" className="relative z-20" />
                    </div>
                    <span className="text-[#a0aaba]">· Ngày đặt {formatOrderDate(order.createdAt)}</span>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-[8px] font-semibold ${status.className}`}>{status.label}</span>
                </header>

                <div className="mx-2.5 rounded-md bg-[#f1f8f5] px-2.5 py-2 sm:mx-3 sm:px-3">
                  {orderItems.length > 0 ? orderItems.map(item => (
                    <BuyerOrderProductRow key={item.orderItemId ?? item.skuId} item={item} sellerName={order.sellerName} linkToProduct={false} />
                  )) : (
                    <div className="flex items-center justify-between py-2 text-[9px] text-[#78869a]">
                      <span>Chưa có thông tin sản phẩm</span>
                      <strong className="text-[#35445a]">{formatVnd(order.subtotal)}</strong>
                    </div>
                  )}
                </div>

                {showRating && (order.buyerRatingComment || Boolean(order.buyerRatingImageIds?.length)) && (
                  <section aria-label="Đánh giá của bạn" className="px-3 py-3 sm:px-4">
                    <h2 className="text-xs font-semibold text-slate-800">Đánh giá của bạn</h2>
                    {order.buyerRatingComment && <p className="mt-1 whitespace-pre-wrap break-words text-xs text-slate-600">{order.buyerRatingComment}</p>}
                    {Boolean(order.buyerRatingImageIds?.length) && (
                      <div className="relative z-20 w-fit">
                        <RatingPhotoGallery imageIds={order.buyerRatingImageIds} />
                      </div>
                    )}
                  </section>
                )}

                <footer className="mt-1 flex flex-wrap items-center justify-between gap-3 border-t border-[#edf1f4] px-3 py-2.5 sm:px-4">
                  {!showRating && <span className="text-[9px] text-[#8b97a8]">Tổng tiền: <strong className="ml-1 text-[11px] font-bold text-[#16835d]">{formatVnd(order.totalAmount)}</strong></span>}
                  {actions && <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>}
                </footer>
              </article>
  );
}
