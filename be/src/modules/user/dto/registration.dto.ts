import { z } from 'zod';
import { loginDto } from './auth.dto.js';

const text = (max: number) => z.string().trim().min(1).max(max).refine(value => !/[\u0000-\u001f\u007f]/.test(value));
const password = z.string().min(8).max(72)
  .refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Mật khẩu tối đa 72 byte UTF-8.')
  .refine(value => /[a-z]/.test(value) && /[A-Z]/.test(value) && /[0-9]/.test(value), 'Mật khẩu cần chữ hoa, chữ thường và số.');
export const registrationDto = z.object({
  username: z.string().trim().toLowerCase().min(3).max(100).regex(/^[a-z0-9_][a-z0-9_.-]*$/),
  name: text(200),
  email: z.string().trim().toLowerCase().pipe(z.email().max(255)),
  phone: z.string().trim().regex(/^\+?[0-9]{8,15}$/),
  identityNumber: text(50).regex(/^[A-Za-z0-9-]{6,50}$/),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER', 'UNSPECIFIED']),
  dateOfBirth: z.iso.date().refine(value => value >= '1900-01-01'),
  address: text(255),
  password,
  confirmPassword: z.string().min(1).max(72),
}).strict().refine(value => value.password === value.confirmPassword, { path: ['confirmPassword'], message: 'Mật khẩu xác nhận không khớp.' });
export type RegistrationInput = z.infer<typeof registrationDto>;
export const verificationDto = z.object({
  username: z.string().trim().toLowerCase().min(3).max(100).regex(/^[a-z0-9_][a-z0-9_.-]*$/),
  code: z.string().regex(/^[0-9]{6}$/),
}).strict();
export const resendVerificationDto = z.union([
  z.object({ resendToken:z.string().max(4096).regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/) }).strict(),
  loginDto,
]);
