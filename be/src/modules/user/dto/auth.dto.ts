import { z } from 'zod';
export const loginDto = z.object({ username: z.string().trim().min(1).max(100), password: z.string().min(1).max(256) }).strict();
export const emptyDto = z.object({}).strict();
export const refreshDto = z.object({ activityAgeMs: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional() }).strict();
export const portalRoleDto = z.enum(['ADMIN', 'BUYER', 'SELLER', 'SUPPORT']);
export const switchRoleDto = z.object({
  roleCode: z.string().trim().min(1).max(50).regex(/^[A-Z][A-Z0-9_]*$/),
}).strict();
