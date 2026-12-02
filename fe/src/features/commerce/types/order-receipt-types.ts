export interface OrderReceiptSummary {
  receipt:{receiptId:string;number:string;issuedAt:string}|null;
}
export interface ReceiptDocument {
  receiptId:string;number:string;issuedAt:string;hash:string|null;verified:boolean;
  orderCode:string;orderId:string;orderedAt:string;recipient:string;address:string;sellerId:string;
  subtotal:string;discount:string;tax:string;shipping:string;total:string;
  items:{itemId:string;name:string;sku:string;quantity:number;price:string;total:string}[];
}
