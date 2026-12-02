import { SellerInventoryList } from './SellerInventoryList';
import { SellerInventoryDetail } from './SellerInventoryDetail';
export interface SellerInventoryPageProps { inventoryId?: string }
export function SellerInventoryPage({ inventoryId }: SellerInventoryPageProps) {
  if (inventoryId) return <SellerInventoryDetail key={inventoryId} inventoryId={inventoryId} />;
  return <SellerInventoryList onOpen={id => { window.location.hash = `#/seller/inventory/${encodeURIComponent(id)}`; }} />;
}
