export interface ReceiptDocument {
    receiptId: string;
    number: string;
    issuedAt: string;
    hash: string | null;
    verified: boolean;
    orderCode: string;
    orderId: string;
    orderedAt: string;
    recipient: string;
    address: string;
    sellerId: string;
    subtotal: string;
    discount: string;
    tax: string;
    shipping: string;
    total: string;
    items: {
        itemId: string;
        name: string;
        sku: string;
        quantity: number;
        price: string;
        total: string;
    }[];
}
export interface ReceiptRow {
    id: string;
    receiptId: string;
    number: string;
    issuedAt: string;
    hash: string | null;
    orderId: string;
    buyerId: string;
    sellerId: string;
}
export type ReceiptSnapshot = Omit<ReceiptDocument, 'receiptId' | 'number' | 'issuedAt' | 'hash' | 'verified'>;
