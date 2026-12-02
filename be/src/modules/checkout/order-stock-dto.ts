import { z } from 'zod';
export const dispatchDto = z.object({ version: z.string().regex(/^[a-f\d]{32}$/), note: z.string().trim().min(5).max(350) }).strict();
export const orderPageDto = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1) }).strict();
export const cancelOrderDto = z.object({ reason: z.string().trim().min(5).max(350) }).strict();
export const orderIdentifierDto = z.union([z.string().regex(/^\d{1,19}$/), z.uuid()]);
