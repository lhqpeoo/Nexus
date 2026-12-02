import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { CloudinaryImageStorage } from '../src/adapters/storage/cloudinary-image-storage.js';
import { readEnv } from '../src/config/env.js';

const config = { cloudName: 'test-cloud', apiKey: '123456789', apiSecret: 'test-only-cloudinary-secret' };
const bytes = Buffer.from('generated-fixture');
function success(form: FormData) {
  const publicId = String(form.get('public_id'));
  return Response.json({ secure_url: `https://res.cloudinary.com/test-cloud/image/upload/v1/${publicId}.png`, public_id: publicId });
}
describe('Cloudinary image storage adapter', () => {
  it('signs exactly the sent fields, sends file bytes over HTTPS and returns no credentials', async () => {
    const fetcher = vi.fn<typeof fetch>(async (url, init) => {
      expect(url).toBe('https://api.cloudinary.com/v1_1/test-cloud/image/upload'); expect(init?.method).toBe('POST');
      const form = init!.body as FormData;
      const canonical = ['allowed_formats', 'overwrite', 'public_id', 'timestamp'].map(key => `${key}=${form.get(key)}`).join('&');
      expect(form.get('signature')).toBe(createHash('sha256').update(canonical + config.apiSecret).digest('hex'));
      expect(form.get('api_key')).toBe(config.apiKey); expect(form.has('api_secret')).toBe(false);
      expect(form.get('overwrite')).toBe('false'); expect(init?.signal).toBeInstanceOf(AbortSignal);
      const file = form.get('file') as File; expect(Buffer.from(await file.arrayBuffer())).toEqual(bytes);
      expect(file.type).toBe('image/png'); return success(form);
    });
    const result = await new CloudinaryImageStorage(config, fetcher).upload(bytes, 'image/png');
    expect(result.imageUrl).toMatch(/^https:\/\/res.cloudinary.com\/test-cloud\/image\/upload\//);
    expect(JSON.stringify(result)).not.toContain(config.apiSecret); expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('retries temporary failures with the same public ID and signature', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('', { status: 503 })).mockImplementation(async (_url, init) => success(init!.body as FormData));
    await new CloudinaryImageStorage(config, fetcher).upload(bytes, 'image/png');
    expect(fetcher).toHaveBeenCalledTimes(2);
    const first = fetcher.mock.calls[0]![1]!.body as FormData; const second = fetcher.mock.calls[1]![1]!.body as FormData;
    expect(first.get('public_id')).toBe(second.get('public_id')); expect(first.get('signature')).toBe(second.get('signature'));
  });
  it('sanitizes credential failures and does not retry rejected requests', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ error: { message: config.apiSecret } }, { status: 403 }));
    const result = new CloudinaryImageStorage(config, fetcher).upload(bytes, 'image/png');
    await expect(result).rejects.toMatchObject({ code: 'IMAGE_STORAGE_CONFIGURATION' });
    await expect(result).rejects.not.toThrow(config.apiSecret); expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('opens its circuit after repeated network failures and recovers after the cooldown', async () => {
    let now = 1700000000000;
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error('Network failure'));
    const storage = new CloudinaryImageStorage(config, fetcher, () => now);
    for (let index = 0; index < 3; index++) await expect(storage.upload(bytes, 'image/png')).rejects.toMatchObject({ code: 'IMAGE_STORAGE_UNAVAILABLE' });
    expect(fetcher).toHaveBeenCalledTimes(6);
    await expect(storage.upload(bytes, 'image/png')).rejects.toMatchObject({ code: 'IMAGE_STORAGE_UNAVAILABLE' }); expect(fetcher).toHaveBeenCalledTimes(6);
    now += 30001; fetcher.mockImplementation(async (_url, init) => success(init!.body as FormData));
    await expect(storage.upload(bytes, 'image/png')).resolves.toHaveProperty('imageUrl'); expect(fetcher).toHaveBeenCalledTimes(7);
  });
  it('requires a complete server-side configuration and does not echo secret values', () => {
    const base = { JWT_SECRET: 'test-secret-'.repeat(6) };
    expect(readEnv(base).CLOUDINARY_CLOUD_NAME).toBeUndefined();
    expect(readEnv({ ...base, CLOUDINARY_CLOUD_NAME: config.cloudName, CLOUDINARY_API_KEY: config.apiKey, CLOUDINARY_API_SECRET: config.apiSecret }).CLOUDINARY_CLOUD_NAME).toBe(config.cloudName);
    expect(() => readEnv({ ...base, CLOUDINARY_API_SECRET: config.apiSecret })).toThrow('CLOUDINARY_CLOUD_NAME');
    expect(() => readEnv({ ...base, CLOUDINARY_API_SECRET: config.apiSecret })).not.toThrow(config.apiSecret);
  });
});
