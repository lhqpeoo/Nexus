import { z } from 'zod';
import { registrationDto } from './registration.dto.js';

export const forgotPasswordDto = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(255)),
}).strict();

export const resetPasswordDto = forgotPasswordDto.extend({
  code: z.string().regex(/^[0-9]{6}$/),
  password: registrationDto.shape.password,
  confirmPassword: registrationDto.shape.confirmPassword,
}).strict().refine(input => input.password === input.confirmPassword, {
  path: ['confirmPassword'], message: 'Mật khẩu xác nhận không khớp.',
});

export type ResetPasswordInput = z.infer<typeof resetPasswordDto>;
