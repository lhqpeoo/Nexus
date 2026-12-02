import { z } from 'zod';

const text = (max: number) => z.string().trim().min(1).max(max).refine(value => !/[\u0000-\u001f\u007f]/.test(value));
const optionalText = z.string().trim().max(100).refine(value => !/[\u0000-\u001f\u007f]/.test(value));
export const profileUpdateDto = z.object({
  fullName: text(100).min(2),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER', 'UNSPECIFIED']),
  dateOfBirth: z.iso.date().refine(value => value >= '1900-01-01' && value < new Date().toISOString().slice(0, 10)),
  address: z.object({ recipientName: text(200), phone: z.string().regex(/^\+?[0-9]{8,15}$/), addressLine: text(255),
    ward: optionalText, district: optionalText, province: optionalText }).strict(),
}).strict();
export const changePasswordDto = z.object({
  currentPassword: z.string().min(1).max(72).refine(value => Buffer.byteLength(value, 'utf8') <= 72),
  newPassword: z.string().min(8).max(72).refine(value => Buffer.byteLength(value, 'utf8') <= 72)
    .refine(value => /[a-z]/.test(value) && /[A-Z]/.test(value) && /[0-9]/.test(value)),
  confirmPassword: z.string().min(1).max(72),
}).strict().refine(value => value.newPassword === value.confirmPassword, { path: ['confirmPassword'], message: 'Mật khẩu xác nhận không khớp.' });
export const submitRatingDto = z.object({
  orderId: z.string().trim().min(1, 'Mã đơn hàng không hợp lệ.').max(100),
  score: z.coerce.number().int().min(1, 'Điểm đánh giá từ 1 đến 5 sao.').max(5, 'Điểm đánh giá từ 1 đến 5 sao.'),
  comment: z.string().trim().max(1000, 'Nhận xét tối đa 1.000 ký tự.').optional().default(''),
}).strict();
export type ProfileUpdateInput = z.infer<typeof profileUpdateDto>;
export type ChangePasswordInput = z.infer<typeof changePasswordDto>;
export type SubmitRatingInput = z.infer<typeof submitRatingDto>;
