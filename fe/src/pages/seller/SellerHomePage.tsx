import { navigateToPath } from "../../components/ui/RouterShim";
import { SellerUI } from "./SellerUI";

export function SellerHomePage() {
  const handleNavigate = (page: string, targetId?: string) => {
    const routeMap: Record<string, string> = {
      'Bảng điều khiển': '/seller',
      'Sản phẩm': '/seller/products',
      'Kho & SKU': '/seller/inventory',
      'Đơn hàng': targetId ? `/seller/orders?id=${encodeURIComponent(targetId)}` : '/seller/orders',
      'Đấu giá': '/seller/auctions',
      'Fulfillment & Shipping': targetId ? `/seller/shipping?tracking=${encodeURIComponent(targetId)}` : '/seller/shipping',
      'Uy tín': '/seller/reputation',
      'Thông báo': '/seller/notifications',
    };
    const targetRoute = routeMap[page] || '/seller';
    navigateToPath(targetRoute);
  };

  return <SellerUI page="Bảng điều khiển" onNavigate={handleNavigate} />;
}
