import { BuyerAuctionDetail } from '../../features/auction/components/BuyerAuctionDetail';

export interface BuyerAuctionDetailPageProps {
  auctionId: string;
}

export function BuyerAuctionDetailPage({ auctionId }: BuyerAuctionDetailPageProps) {
  return <BuyerAuctionDetail auctionId={auctionId} />;
}
