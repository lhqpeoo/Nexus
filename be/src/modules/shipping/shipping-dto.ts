import { z } from 'zod';

export const carrierCodeDto = z.enum(['GHN', 'GHTK']);
export const shipmentStatusDto = z.enum([
  'READY_FOR_PICKUP',
  'PICKING',
  'PICKED_UP',
  'IN_TRANSIT',
  'DELIVERED',
  'FAILED',
  'RETURNED',
  'CANCELLED',
]);

export const shipmentIdDto = z.object({ shipmentId: z.string().trim().min(1).max(100) }).strict();
export const orderIdDto = z.object({ orderId: z.string().trim().min(1).max(100) }).strict();
export const shipmentListDto = z.object({
  status: shipmentStatusDto.optional(),
  carrier: carrierCodeDto.optional(),
  search: z.string().trim().max(100).optional(),
}).strict();
export const quoteDto = z.object({ orderId: z.string().trim().min(1).max(100) }).strict();
export const createShipmentDto = z.object({
  orderId: z.string().trim().min(1).max(100),
  carrierCode: carrierCodeDto,
}).strict();
export const updateShipmentStatusDto = z.object({
  status: shipmentStatusDto,
  ghnStatus: z.string().trim().min(1).max(100).optional(),
  note: z.string().trim().max(500).optional(),
  location: z.string().trim().max(200).optional(),
  failureReason: z.string().trim().max(500).optional(),
  eventKey: z.string().trim().min(1).max(200).optional(),
}).strict();
export const updateGhnOrderStatusDto = z.object({
  status: shipmentStatusDto,
  ghnStatus: z.string().trim().min(1).max(100).optional(),
}).strict();
export const ghnWebhookDto = z.object({
  OrderCode: z.string().trim().min(1).max(100),
  Status: z.string().trim().min(1).max(100),
  Reason: z.string().trim().max(500).optional(),
  LastUpdate: z.union([z.string().trim().max(100), z.number()]).nullish(),
}).passthrough();

export type CarrierCode = z.infer<typeof carrierCodeDto>;
export type ShipmentStatus = z.infer<typeof shipmentStatusDto>;
export type ShipmentListQuery = z.infer<typeof shipmentListDto>;
export type CreateShipmentInput = z.infer<typeof createShipmentDto>;
export type UpdateGhnOrderStatusInput = z.infer<typeof updateGhnOrderStatusDto>;
export type GhnWebhookInput = z.infer<typeof ghnWebhookDto>;
export type UpdateShipmentStatusInput = Omit<z.infer<typeof updateShipmentStatusDto>, 'eventKey'> & {
  eventKey: string;
};