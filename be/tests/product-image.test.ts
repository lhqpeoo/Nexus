import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readdir, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { hash } from 'bcryptjs';
import { MemoryStore } from './memory-store.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { createApp, logger } from '../src/app.js';
import { ProductImageRepository } from '../src/modules/catalog/product-image-repository.js';
import { ProductImageService } from '../src/modules/catalog/product-image-service.js';
import { SellerProductService } from '../src/modules/catalog/seller-product-service.js';
import { createSellerProductDto } from '../src/modules/catalog/seller-product-dto.js';

// Generated fixture only: no files from the user's photo folders are read.
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=', 'base64');
const origin = 'http://localhost:8443';
let directory: string;
beforeEach(async () => { logger.level = 'silent'; directory = await mkdtemp(join(tmpdir(), 'nexus-image-test-')); });
afterEach(async () => { for (const name of await readdir(directory)) await rm(join(directory, name)); await rmdir(directory); });
async function fixture() {
  const store = new MemoryStore(await hash('image-test-password', 4)); store.roles = ['SELLER']; store.permissions.push('PRODUCT.CREATE');
  const auth = new AuthService(store, new AccessTokens('image-test-secret-'.repeat(4)));
  const session = await auth.login('buyer', 'image-test-password', { ip: '127.0.0.1', userAgent: 'image-test', traceId: 'image-test' });
  const uploadToCloud = vi.fn(async (_bytes: Buffer, _mime: string) => ({ imageUrl: 'https://res.cloudinary.com/test-cloud/image/upload/v1/nexus/products/test.png', publicId: 'nexus/products/test' }));
  const repository = new ProductImageRepository(directory);
  const images = new ProductImageService(repository, true, { upload: uploadToCloud });
  const products = new SellerProductService({ async transaction() { throw new Error('Not used'); } }, images);
  const app = createApp(auth, { origin, secure: false, sellerProducts: products });
  const upload = () => request(app).post('/api/v1/seller/products/images').set('Origin', origin).set('X-Nexus-Request', '1').set('Authorization', `Bearer ${session.accessToken}`);
  return { app, upload, store, images, uploadToCloud, repository };
}
describe('Cloudinary product image upload', () => {
  it('passes selected bytes to Cloudinary storage and returns an online URL that product DTO accepts', async () => {
    const { upload, uploadToCloud } = await fixture();
    const response = await upload().set('Content-Type', 'image/png').send(png);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    const url: string = response.body.data.imageUrl;
    expect(url).toMatch(/^https:\/\/res\.cloudinary\.com\//);
    expect(uploadToCloud).toHaveBeenCalledWith(png, 'image/png');
    expect(await readdir(directory)).toEqual([]);
    expect(createSellerProductDto.parse({ productName: 'Ảnh online', description: 'Mô tả', categoryId: '1', warehouseId: '1', basePrice: '100', quantity: 1, weightGrams: 1, images: [{ imageUrl: url }] }).images[0]!.imageUrl).toBe(url);
  });
  it('requires login, SELLER, PRODUCT.CREATE and a valid origin before saving any bytes', async () => {
    const { app, upload, store, uploadToCloud } = await fixture();
    expect((await request(app).post('/api/v1/seller/products/images').set('Origin', origin).set('X-Nexus-Request', '1').set('Content-Type', 'image/png').send(png)).status).toBe(401);
    store.roles = ['BUYER']; expect((await upload().set('Content-Type', 'image/png').send(png)).status).toBe(403);
    store.roles = ['SELLER']; store.permissions = store.permissions.filter(p => p !== 'PRODUCT.CREATE');
    expect((await upload().set('Content-Type', 'image/png').send(png)).status).toBe(403);
    expect((await upload().set('Origin', 'https://other.example').set('Content-Type', 'image/png').send(png)).status).toBe(403);
    expect(await readdir(directory)).toEqual([]);
    expect(uploadToCloud).not.toHaveBeenCalled();
  });
  it('rejects a page or a disguised file, wrong MIME, oversized uploads and traversal', async () => {
    const { app, upload, images } = await fixture();
    expect((await upload().set('Content-Type', 'image/png').send(Buffer.from('<html>not an image</html>'))).status).toBe(400);
    expect((await upload().set('Content-Type', 'image/jpeg').send(png)).status).toBe(400);
    expect((await upload().set('Content-Type', 'image/png').send(Buffer.alloc(5 * 1024 * 1024 + 1))).status).toBe(413);
    expect((await request(app).get('/api/v1/seller/products/images/not-a-file.png')).status).toBe(404);
    await expect(images.read('../../.env')).rejects.toMatchObject({ code: 'IMAGE_NOT_FOUND' });
    expect(await readdir(directory)).toEqual([]);
  });
  it('does not silently save files locally if Cloudinary is missing', async () => {
    const disabled = new ProductImageService(new ProductImageRepository(directory), false);
    await expect(disabled.upload(png, 'image/png')).rejects.toMatchObject({ code: 'IMAGE_UPLOAD_UNAVAILABLE' });
    expect(await readdir(directory)).toEqual([]);
  });
  it('keeps existing local image URLs readable without uploading new files locally', async () => {
    const { app, repository } = await fixture();
    const name = await repository.save(png, 'png');
    const read = await request(app).get('/api/v1/seller/products/images/' + name);
    expect(read.status).toBe(200); expect(read.headers['content-type']).toContain('image/png');
    expect(read.headers['x-content-type-options']).toBe('nosniff'); expect(Buffer.compare(read.body, png)).toBe(0);
  });
});
