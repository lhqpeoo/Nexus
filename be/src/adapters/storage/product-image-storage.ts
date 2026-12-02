export interface StoredProductImage { imageUrl: string; publicId: string }
export interface ProductImageStorage {
  upload(bytes: Buffer, mime: string): Promise<StoredProductImage>;
}
export interface CloudinaryCredentials { cloudName: string; apiKey: string; apiSecret: string }
