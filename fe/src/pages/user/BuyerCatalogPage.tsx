import { useAuth } from '../../context/AuthContext';
import { CartAddButton } from '../../features/commerce/components/CartAddButton';
import { BuyerCatalogView } from '../../features/catalog/components/BuyerCatalogView';

export interface BuyerCatalogPageProps {
  mode: 'home' | 'products';
  initialProductId?: string;
  initialCategorySlug?: string;
  initialSearch?: string;
}

export function BuyerCatalogPage({
  mode,
  initialProductId,
  initialCategorySlug = 'ALL',
  initialSearch = '',
}: BuyerCatalogPageProps) {
  const auth = useAuth();
  const user = auth.session?.user;
  const isBuyer = Boolean(user?.roles?.includes('BUYER'));
  const canCreateCart =
    isBuyer &&
    (user?.permissions ? user.permissions.includes('CART.CREATE') : true);

  return (
    <BuyerCatalogView
      mode={mode}
      initialProductId={initialProductId}
      initialCategorySlug={initialCategorySlug}
      initialSearch={initialSearch}
      renderPurchaseAction={(skuId, quantity, enabled, productId, options) => (
        <CartAddButton
          key={skuId || productId}
          skuId={skuId}
          productId={productId}
          quantity={quantity}
          enabled={enabled}
          canBuy={isBuyer}
          permitted={canCreateCart}
          {...options}
        />
      )}
    />
  );
}
