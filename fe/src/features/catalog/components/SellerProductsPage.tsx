import { useState } from 'react';
import { navigateToPath } from '../../../components/ui/RouterShim';
import { useAuth } from '../../../context/AuthContext';
import type { CreatedSellerProduct } from '../types/seller-product-types';
import { CreateProductPage } from './CreateProductPage';
import { SellerProductList } from './SellerProductList';
import { SellerProductDetail } from './SellerProductDetail';
import { SellerEditProductPage } from './SellerEditProductPage';

export interface SellerProductsPageProps {
  creating?: boolean;
  subRoute?: string;
}

export function SellerProductsPage({ creating, subRoute = '' }: SellerProductsPageProps) {
  const { session } = useAuth();
  const [created, setCreated] = useState<CreatedSellerProduct>();
  const permissions = session?.user.permissions;
  const canCreate = !!session?.user.roles.includes('SELLER') && (!permissions || permissions.includes('PRODUCT.CREATE'));

  const normalized = subRoute.toLowerCase();
  const isCreateRoute = creating || normalized === '/seller/products/create';
  const isEditRoute = normalized.startsWith('/seller/products/') && normalized.endsWith('/edit');
  const isDetailRoute = !isCreateRoute && !isEditRoute && normalized.startsWith('/seller/products/') && normalized !== '/seller/products';

  let targetId = '';
  if (isEditRoute) {
    targetId = subRoute.slice('/seller/products/'.length).replace(/\/edit$/i, '');
  } else if (isDetailRoute) {
    targetId = subRoute.slice('/seller/products/'.length);
  }

  if (isCreateRoute) {
    return canCreate ? (
      <CreateProductPage
        onCreated={product => {
          setCreated(product);
          navigateToPath('/seller/products');
        }}
      />
    ) : (
      <p role="alert" className="p-8 text-sm text-rose-700">
        Bạn không có quyền đăng sản phẩm.
      </p>
    );
  }

  if (isEditRoute && targetId) {
    return (
      <SellerEditProductPage
        productId={targetId}
        onSuccess={() => {
          navigateToPath(`/seller/products/${targetId}`);
        }}
      />
    );
  }

  if (isDetailRoute && targetId) {
    return (
      <SellerProductDetail
        productId={targetId}
        onBack={() => {
          navigateToPath('/seller/products');
        }}
      />
    );
  }

  return (
    <div className="space-y-6 text-slate-800">
      {created && (
        <div
          role="status"
          className="flex items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800"
        >
          <span>
            Đã {created.status === 'DRAFT' ? 'lưu nháp' : 'đăng bán'} “{created.productName}” thành công. Mã sản phẩm: #{created.productId}.
          </span>
          <button
            type="button"
            aria-label="Đóng thông báo"
            onClick={() => setCreated(undefined)}
            className="px-2 text-base font-bold cursor-pointer"
          >
            ×
          </button>
        </div>
      )}
      <SellerProductList canCreate={canCreate} />
    </div>
  );
}
