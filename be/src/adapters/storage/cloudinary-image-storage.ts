import { createHash, randomUUID } from 'node:crypto';
import { AppError } from '../../shared/errors.js';
import type { CloudinaryCredentials, ProductImageStorage, StoredProductImage } from './product-image-storage.js';

export class CloudinaryImageStorage implements ProductImageStorage {
  private failures = 0;
  private unavailableUntil = 0;
  constructor(private config: CloudinaryCredentials, private fetcher: typeof fetch = fetch, private now: () => number = Date.now) {}

  async upload(bytes: Buffer, mime: string): Promise<StoredProductImage> {
    if (this.now() < this.unavailableUntil) throw this.unavailable();
    // Retry the same public ID without overwriting, so a lost response does not create duplicate assets.
    const params: Record<string, string> = { allowed_formats: 'jpg,png,webp', overwrite: 'false',
      public_id: `nexus/products/${randomUUID()}`, timestamp: String(Math.floor(this.now() / 1000)) };
    const signature = createHash('sha256').update(Object.keys(params).sort().map(key => `${key}=${params[key]}`).join('&') + this.config.apiSecret).digest('hex');
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await this.send(bytes, mime, params, signature);
        this.failures = 0; return result;
      } catch (error) {
        // User input and invalid credentials should not be retried automatically.
        if (error instanceof AppError) throw error;
        if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 150));
      }
    }
    if (++this.failures >= 3) this.unavailableUntil = this.now() + 30000;
    throw this.unavailable();
  }
  private unavailable() { return new AppError(503, 'IMAGE_STORAGE_UNAVAILABLE', 'Dịch vụ lưu ảnh đang bận. Vui lòng thử tải lại ảnh sau.'); }
  private async send(bytes: Buffer, mime: string, params: Record<string, string>, signature: string): Promise<StoredProductImage> {
    const body = new FormData();
    for (const [key, value] of Object.entries(params)) body.append(key, value);
    body.append('api_key', this.config.apiKey); body.append('signature', signature);
    const extension = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    body.append('file', new Blob([new Uint8Array(bytes)], { type: mime }), `product.${extension}`);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await this.fetcher(`https://api.cloudinary.com/v1_1/${encodeURIComponent(this.config.cloudName)}/image/upload`, {
        method: 'POST', body, signal: controller.signal, redirect: 'error',
      });
      if (response.status === 401 || response.status === 403) throw new AppError(503, 'IMAGE_STORAGE_CONFIGURATION', 'Cloudinary từ chối cấu hình đăng nhập. Vui lòng kiểm tra cấu hình BE.');
      if (response.status === 429 || response.status >= 500) throw new Error('Temporary storage failure');
      if (!response.ok) throw new AppError(422, 'IMAGE_UPLOAD_REJECTED', 'Cloudinary chưa chấp nhận ảnh. Vui lòng kiểm tra định dạng ảnh và cấu hình BE.');
      const data: unknown = await response.json();
      if (!data || typeof data !== 'object' || !('secure_url' in data) || typeof data.secure_url !== 'string'
        || !('public_id' in data) || typeof data.public_id !== 'string' || data.public_id !== params.public_id) throw new Error('Invalid storage response');
      const url = new URL(data.secure_url);
      if (url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com' || url.username || url.password
        || !url.pathname.startsWith(`/${this.config.cloudName}/image/upload/`) || data.secure_url.length > 1000) throw new Error('Invalid image delivery URL');
      return { imageUrl: data.secure_url, publicId: data.public_id };
    } finally { clearTimeout(timeout); }
  }
}
