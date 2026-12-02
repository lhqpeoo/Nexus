import type pg from 'pg';
import { AppError } from '../../shared/errors.js';
import type { RatingImage } from '../iam/profile-rating-images.js';

export async function readComplaintForm(body: unknown, contentType: string | undefined) {
  if (!Buffer.isBuffer(body) || !contentType) {
    throw new AppError(400, 'COMPLAINT_FORM_REQUIRED', 'Vui lòng gửi biểu mẫu khiếu nại kèm ảnh.');
  }
  return new Response(new Uint8Array(body), { headers: { 'Content-Type': contentType } }).formData()
    .catch(() => { throw new AppError(400, 'INVALID_COMPLAINT_FORM', 'Không đọc được biểu mẫu. Vui lòng chọn lại ảnh.'); });
}

export async function readComplaintEvidence(form: FormData, required: boolean): Promise<RatingImage[]> {
  const files = form.getAll('photos');
  if (required && !files.length) {
    throw new AppError(400, 'COMPLAINT_EVIDENCE_REQUIRED', 'Vui lòng đính kèm ít nhất một ảnh bằng chứng.');
  }
  if (files.length > 3) {
    throw new AppError(400, 'TOO_MANY_COMPLAINT_IMAGES', 'Chỉ được đính kèm tối đa 3 ảnh.');
  }
  return Promise.all(files.map(async file => {
    if (typeof file === 'string' || file.size === 0 || file.size > 5 * 1024 * 1024) {
      throw new AppError(400, 'INVALID_COMPLAINT_IMAGE_SIZE', 'Mỗi ảnh phải có dung lượng tối đa 5 MB.');
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    const jpeg = file.type === 'image/jpeg' && bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'));
    const png = file.type === 'image/png' && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
    if (!jpeg && !png) {
      throw new AppError(400, 'INVALID_COMPLAINT_IMAGE', 'Chỉ hỗ trợ ảnh JPG hoặc PNG hợp lệ.');
    }
    return { contentType: file.type, bytes };
  }));
}

export async function saveComplaintEvidence(
  client: pg.PoolClient, requestId: string, party: 'BUYER' | 'SELLER', images: readonly RatingImage[],
) {
  for (const [index, image] of images.entries()) {
    await client.query(
      `INSERT INTO public.order_complaint_evidence (request_id, party, position, content_type, image_bytes)
       VALUES ($1::bigint, $2, $3, $4, $5)`,
      [requestId, party, index + 1, image.contentType, image.bytes],
    );
  }
}
