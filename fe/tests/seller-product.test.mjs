import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
let server, validateProductForm, productPayload, SellerProductFields, CreateProductPage, sellerProductService, apiClient;
before(async () => {
  server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false }, esbuild: { jsx: 'automatic' } });
  ({ validateProductForm, productPayload } = await server.ssrLoadModule('/src/features/catalog/services/seller-product-validation.ts'));
  ({ SellerProductFields } = await server.ssrLoadModule('/src/features/catalog/components/SellerProductFields.tsx'));
  ({ CreateProductPage } = await server.ssrLoadModule('/src/features/catalog/components/CreateProductPage.tsx'));
  ({ sellerProductService } = await server.ssrLoadModule('/src/features/catalog/services/seller-product-service.ts'));
  ({ apiClient } = await server.ssrLoadModule('/src/api/api-client.ts'));
});
after(async () => { await server?.close(); });
const form = { productName: ' Sản phẩm mới ', description: ' Mô tả ', categoryId: '71', warehouseId: '42',
  basePrice: '999999999999', quantity: '7', weightGrams: '500', brand: '', skuCode: '', conditionType: 'NEW' };
test('validates required fields, integers, price limits and draft vs published products', () => {
  assert.deepEqual(validateProductForm(form, 'ACTIVE'), {});
  assert.ok(validateProductForm({ ...form, quantity: '0' }, 'ACTIVE').quantity);
  assert.deepEqual(validateProductForm({ ...form, basePrice: '0', quantity: '0' }, 'DRAFT'), {});
  for (const [field, value] of [['basePrice', '1.5'], ['basePrice', '10000000000000000'], ['quantity', '1.5'], ['quantity', '2147483648'],
    ['categoryId', ''], ['warehouseId', ''], ['description', '   '], ['weightGrams', '0'], ['skuCode', 'not valid']]) {
    assert.ok(validateProductForm({ ...form, [field]: value }, 'ACTIVE')[field], `${field}: ${value}`);
  }
});
test('payload preserves price precision and leaves images empty and ownership to server', () => {
  const payload = productPayload(form, 'ACTIVE');
  assert.equal(payload.basePrice, '999999999999'); assert.equal(payload.quantity, 7); assert.equal(payload.productName, 'Sản phẩm mới');
  assert.deepEqual(payload.images, []); assert.equal(payload.skuCode, undefined); assert.equal('sellerId' in payload, false);
});
test('renders category and warehouse IDs from supplied API data, associates validation labels', () => {
  const html = renderToStaticMarkup(createElement(SellerProductFields, { form, errors: { productName: 'Tên chưa hợp lệ' }, change() {},
    categories: [{ categoryId: '71', categoryName: 'Danh mục API thử nghiệm', children: [] }],
    options: { warehouses: [{ warehouseId: '42', warehouseName: 'Kho API', warehouseCode: 'API-42' }], maxImages: 5 } }));
  assert.match(html, /value="71"[^>]*>Danh mục API thử nghiệm/); assert.match(html, /value="42"[^>]*>Kho API/);
  assert.match(html, /aria-describedby="productName-error"/); assert.doesNotMatch(html, /type="file"/);
});
test('image area is empty and submit is disabled until real options load', () => {
  const html = renderToStaticMarkup(createElement(CreateProductPage, { onCreated() {} }));
  assert.match(html, /Chưa có ảnh/); assert.match(html, /<fieldset disabled/); assert.doesNotMatch(html, /<img/);
  assert.match(html, /type="file"/); assert.doesNotMatch(html, /type="url"|Thêm ảnh từ URL|đường dẫn ảnh online/);
  assert.match(html, /Chọn ảnh từ máy/);
});
test('image URL validation accepts online HTTPS images and rejects local or invalid URLs', async () => {
  const { validateProductImageUrl } = await server.ssrLoadModule('/src/features/catalog/hooks/use-product-images.ts');
  assert.equal(validateProductImageUrl('https://res.cloudinary.com/demo/image/upload/sample.jpg'), 'https://res.cloudinary.com/demo/image/upload/sample.jpg');
  for (const url of ['not-a-url', 'file:///photo.jpg', 'http://example.com/a.png', 'data:image/png;base64,test', 'blob:https://example.com/test']) assert.equal(validateProductImageUrl(url), null);
});
test('file validation accepts supported images, rejects empty, oversized and unsupported formats', async () => {
  const { validateProductImageFile } = await server.ssrLoadModule('/src/features/catalog/hooks/use-product-images.ts');
  assert.equal(validateProductImageFile({ type: 'image/jpeg', size: 1024 }), null);
  assert.equal(validateProductImageFile({ type: 'image/png', size: 5 * 1024 * 1024 }), null);
  for (const file of [{ type: 'image/png', size: 0 }, { type: 'image/png', size: 5 * 1024 * 1024 + 1 }, { type: 'image/svg+xml', size: 1024 }]) assert.ok(validateProductImageFile(file));
});
test('uploads selected image bytes through BE without sending Cloudinary credentials from FE', async () => {
  const original = apiClient.defaults.adapter;
  try {
    let captured;
    apiClient.defaults.adapter = async config => { captured = config; return { data: { data: { imageUrl: 'https://res.cloudinary.com/test-cloud/image/upload/test.png', publicId: 'test' } }, status: 201, statusText: 'Created', headers: {}, config }; };
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'generated.png', { type: 'image/png' });
    const result = await sellerProductService.uploadImage(file);
    assert.equal(captured.url, '/seller/products/images'); assert.equal(captured.headers.get('Content-Type'), 'image/png');
    assert.equal(captured.data, file); assert.match(result.imageUrl, /^https:\/\//);
    assert.doesNotMatch(JSON.stringify(captured.headers), /api_secret|cloudinary_api_key/i);
  } finally { apiClient.defaults.adapter = original; }
});
test('service posts to real seller endpoint with a stable retry key and propagates failures', async () => {
  const original = apiClient.defaults.adapter; const calls = [];
  try {
    apiClient.defaults.adapter = async config => {
      calls.push(config);
      return { data: { data: { productId: '101' } }, status: 201, statusText: 'Created', headers: {}, config };
    };
    const payload = { ...productPayload(form, 'ACTIVE'), images: [{ imageUrl: 'https://images.example.com/dong-ho.jpg', altText: 'Đồng hồ' }] };
    const key = '4bc628f8-0919-4d35-b30f-e05d59630227';
    assert.equal((await sellerProductService.create(payload, key)).productId, '101');
    await sellerProductService.create(payload, key);
    assert.equal(calls[0].url, '/seller/products'); assert.equal(calls[0].headers.get('Idempotency-Key'), key);
    assert.equal(calls[1].headers.get('Idempotency-Key'), key); assert.equal(JSON.parse(calls[0].data).basePrice, form.basePrice);
    assert.deepEqual(JSON.parse(calls[0].data).images, payload.images);
    assert.ok(calls.every(call => call.url === '/seller/products'));
    apiClient.defaults.adapter = async () => { throw new Error('Server unavailable'); };
    await assert.rejects(sellerProductService.create(payload, key), /Server unavailable/);
  } finally { apiClient.defaults.adapter = original; }
});
