export interface SellerProduct {
  productId: string; productName: string; categoryId: string; categoryName: string;
  basePrice: string; status: string; quantity: number; imageUrl: string | null; createdAt: string;
}
export interface CreatedSellerProduct extends SellerProduct { skuId: string; skuCode: string; warehouseId: string }
export interface SellerProductPageData { items: SellerProduct[]; totalItems: number; page: number; pageSize: number; totalPages: number }
export interface SellerProductOptions { warehouses: { warehouseId: string; warehouseName: string; warehouseCode: string }[]; maxImages: number }
export interface SellerProductFormData {
  productName: string; description: string; categoryId: string; basePrice: string; quantity: string;
  warehouseId: string; conditionType: 'NEW' | 'LIKE_NEW' | 'USED' | 'REFURBISHED';
  brand: string; weightGrams: string; skuCode: string;
}
export interface CreateSellerProductInput extends Omit<SellerProductFormData, 'quantity' | 'weightGrams' | 'skuCode'> {
  quantity: number; weightGrams: number; skuCode?: string; status: 'ACTIVE' | 'DRAFT'; images: { imageUrl: string; altText: string }[];
}
export type ProductFormErrors = Partial<Record<keyof SellerProductFormData, string>>;

export interface SellerProductImage {
  imageId: string;
  imageUrl: string;
  altText: string;
  isPrimary: boolean;
  sortOrder: number;
}

export interface SellerProductSku {
  skuId: string;
  skuCode: string;
  variantName: string | null;
  price: string;
  weightGrams: number | null;
  quantity: number;
  status: string;
  warehouseId?: string | null;
  warehouseName?: string | null;
}

export interface SellerProductDetailData extends SellerProduct {
  internalId: string;
  slug: string;
  description: string | null;
  conditionType: 'NEW' | 'LIKE_NEW' | 'USED' | 'REFURBISHED';
  brand: string | null;
  weightGrams: number | null;
  warehouseId: string | null;
  warehouseName: string | null;
  skuId?: string;
  skuCode?: string;
  skus: SellerProductSku[];
  images: SellerProductImage[];
  updatedAt?: string;
}

export interface UpdateSellerProductInput {
  productName?: string;
  description?: string;
  categoryId?: string;
  conditionType?: 'NEW' | 'LIKE_NEW' | 'USED' | 'REFURBISHED';
  basePrice?: string;
  brand?: string;
  weightGrams?: number;
  status?: 'ACTIVE' | 'DRAFT' | 'INACTIVE';
  images?: { imageUrl: string; altText: string }[];
}

export interface EditProductFormData {
  productName: string;
  description: string;
  categoryId: string;
  conditionType: 'NEW' | 'LIKE_NEW' | 'USED' | 'REFURBISHED';
  basePrice: string;
  brand: string;
  weightGrams: string;
  status: 'ACTIVE' | 'DRAFT' | 'INACTIVE';
  images: { imageUrl: string; altText: string }[];
}

export type EditProductFormErrors = Partial<Record<keyof EditProductFormData, string>>;

