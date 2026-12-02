import { z } from 'zod';
export const inventoryIdDto = z.uuid();
export const inventoryPageDto = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(10) }).strict();
export const inventoryQueryDto = inventoryPageDto.extend({
  q: z.string().trim().max(120).default(''), warehouseId: z.uuid().optional(),
  status: z.enum(['ALL', 'AVAILABLE', 'OUT_OF_STOCK', 'RESERVED', 'UNAVAILABLE']).default('ALL'),
}).strict();
export const adjustInventoryDto = z.object({
  action: z.enum(['INBOUND', 'OUTBOUND', 'MARK_UNAVAILABLE', 'RESTORE']),
  quantity: z.number().int().min(1).max(2147483647), reason: z.string().trim().min(5).max(350),
  expectedVersion: z.string().regex(/^[a-f\d]{32}$/),
}).strict();
export const inventoryRequestKeyDto = z.uuid();
