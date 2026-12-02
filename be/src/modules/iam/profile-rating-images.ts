import { AppError } from '../../shared/errors.js';

export interface RatingImage {
  contentType: string;
  bytes: Buffer;
}

const maxImageSizeMb = 5;
const maxImageSize = maxImageSizeMb * 1024 * 1024;

function hasImageSignature(bytes: Buffer, mime: string) {
  if (mime === 'image/jpeg') return bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  if (mime === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  return false;
}

export async function parseRatingForm(body: Buffer, contentType: string) {
  const form = await new Response(new Uint8Array(body), {
    headers: { 'Content-Type': contentType },
  }).formData().catch(() => {
    throw new AppError(400, 'INVALID_RATING_FORM', 'Không đọc được ảnh đính kèm. Vui lòng chọn lại ảnh.');
  });
  const photos = form.getAll('photos');
  if (photos.length > 3) {
    throw new AppError(400, 'TOO_MANY_RATING_IMAGES', 'Mỗi đánh giá chỉ được đính kèm tối đa 3 ảnh.');
  }
  const images = await Promise.all(photos.map(async (file): Promise<RatingImage> => {
    if (typeof file === 'string' || file.size === 0 || file.size > maxImageSize) {
      throw new AppError(400, 'INVALID_RATING_IMAGE_SIZE', `Mỗi ảnh phải có dung lượng tối đa ${maxImageSizeMb} MB.`);
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!hasImageSignature(bytes, file.type)) {
      throw new AppError(400, 'INVALID_RATING_IMAGE', 'Chỉ hỗ trợ ảnh JPG hoặc PNG hợp lệ.');
    }
    return { contentType: file.type, bytes };
  }));
  return {
    input: { orderId: form.get('orderId'), score: form.get('score'), comment: form.get('comment') ?? undefined },
    images,
  };
}
