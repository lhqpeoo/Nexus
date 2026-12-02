import { BuyerCatalogPage } from './BuyerCatalogPage';

export interface BuyerHomePageProps {
  initialSearch?: string;
}

export function BuyerHomePage({ initialSearch = '' }: BuyerHomePageProps) {
  return <BuyerCatalogPage mode="home" initialSearch={initialSearch} />;
}
