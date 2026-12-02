import { AppError } from '../../shared/errors.js';
import type { ProductImageRepository } from './product-image-repository.js';
import type { ProductImageStorage } from '../../adapters/storage/product-image-storage.js';

export class ProductImageService {
  constructor(private repository: ProductImageRepository, private enabled: boolean, private storage?: ProductImageStorage) {}
  private ready() {
    if (!this.enabled) throw new AppError(503, 'IMAGE_UPLOAD_UNAVAILABLE', 'Upload ảnh local chỉ dùng khi chạy development. Cần cấu hình lưu trữ ảnh cho môi trường này.');
  }
  async upload(bytes: unknown, mime: string) {
    if (!this.storage) throw new AppError(503, 'IMAGE_UPLOAD_UNAVAILABLE', 'BE chưa cấu hình Cloudinary. Cần CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY và CLOUDINARY_API_SECRET trong .env của BE.');
    if (!Buffer.isBuffer(bytes) || bytes.length === 0 || bytes.length > 5 * 1024 * 1024) throw new AppError(400, 'INVALID_IMAGE', 'Chọn ảnh JPG, PNG hoặc WebP, tối đa 5 MB.');
    const png = bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
    const jpeg = bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const webp = bytes.length >= 16 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
    const extension = png && mime === 'image/png' ? 'png' : jpeg && mime === 'image/jpeg' ? 'jpg' : webp && mime === 'image/webp' ? 'webp' : null;
    if (!extension) throw new AppError(400, 'INVALID_IMAGE', 'Nội dung file không phải ảnh JPG, PNG hoặc WebP hợp lệ.');
    return this.storage.upload(bytes, mime);
  }
  async read(name: string) {
    this.ready();
    const bytes = await this.repository.read(name);
    const type = name.endsWith('.png') ? 'image/png' : name.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
    return { bytes, type };
  }
}
