import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { AppError } from '../../shared/errors.js';

export const localProductImageName = /^[a-f0-9]{32}\.(jpg|png|webp)$/;
export class ProductImageRepository {
  private directory: string;
  constructor(directory: string) { this.directory = resolve(directory); }
  async save(bytes: Buffer, extension: string) {
    const name = `${randomBytes(16).toString('hex')}.${extension}`;
    if (!localProductImageName.test(name)) throw new Error('Unsupported image format');
    await mkdir(this.directory, { recursive: true });
    await writeFile(resolve(this.directory, name), bytes, { flag: 'wx' });
    return name;
  }
  async read(name: string) {
    if (!localProductImageName.test(name)) throw new AppError(404, 'IMAGE_NOT_FOUND', 'Không tìm thấy ảnh.');
    try { return await readFile(resolve(this.directory, name)); }
    catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') throw new AppError(404, 'IMAGE_NOT_FOUND', 'Không tìm thấy ảnh.');
      throw error;
    }
  }
}
