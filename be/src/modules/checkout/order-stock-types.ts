export interface FulfillmentOrderItem { productName: string; skuCode: string; quantity: number }
export interface FulfillmentOrder {
  orderId: string; orderCode: string; status: string; paymentMethod: string; createdAt: string;
  items: FulfillmentOrderItem[]; version: string;
}
export interface FulfillmentOrderPage { items: FulfillmentOrder[]; page: number; totalPages: number; totalItems: number }
