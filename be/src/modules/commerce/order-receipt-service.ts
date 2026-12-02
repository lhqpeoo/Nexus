import { createHash } from 'node:crypto';
import { AppError } from '../../shared/errors.js';
import { OrderMessageService } from '../notifications/order-message-service.js';
import type { OrderReceiptRepository } from './order-receipt-repository.js';
import type { ReceiptRow, ReceiptSnapshot } from './order-receipt-types.js';
function documentHash(receipt: ReceiptRow, snapshot: ReceiptSnapshot) {
    return createHash('sha256').update(JSON.stringify({ number: receipt.number, issuedAt: receipt.issuedAt, ...snapshot })).digest('hex');
}
export class OrderReceiptService {
    constructor(private readonly repository: OrderReceiptRepository) { }
    async issueCompleted() {
        return this.repository.transaction(async (db) => {
            const orders = await this.repository.candidates(db);
            for (const order of orders) {
                const receipt = await this.repository.insert(db, order);
                const snapshot = await this.repository.snapshot(order.uuid, db);
                await this.repository.publish(db, receipt, documentHash(receipt, snapshot));
                await new OrderMessageService(db).send(receipt.buyerId,receipt.receiptId,'INVOICE',
                    'Biên nhận đơn hàng đã sẵn sàng',`Biên nhận ${receipt.number} cho đơn ${snapshot.orderCode}. Xem tại /receipts/${receipt.receiptId}`,
                    {type:'INVOICE',id:receipt.id});
            }
            return orders.length;
        });
    }
    async forOrder(orderId: string) {
        const row = await this.repository.find(orderId, undefined, true);
        return row ? { receiptId: row.receiptId, number: row.number, issuedAt: row.issuedAt } : null;
    }
    async document(receiptId: string, user: {
        id: string;
        roles: string[];
        permissions: string[];
    }) {
        const receipt = await this.repository.find(receiptId);
        if (!receipt)
            throw new AppError(404, 'RECEIPT_NOT_FOUND', 'Không tìm thấy biên nhận.');
        const staff = user.roles.some(role => ['ADMIN', 'SUPPORT'].includes(role)) && user.permissions.includes('ORDER.VIEW');
        if (!staff && user.id !== receipt.buyerId && user.id !== receipt.sellerId)
            throw new AppError(404, 'RECEIPT_NOT_FOUND', 'Không tìm thấy biên nhận.');
        const snapshot = await this.repository.snapshot(receipt.orderId);
        const verified = receipt.hash !== null && receipt.hash === documentHash(receipt, snapshot);
        if (receipt.hash && !verified)
            throw new AppError(409, 'RECEIPT_CHANGED', 'Dữ liệu đơn gốc đã thay đổi, biên nhận cần được đối soát.');
        return { ...snapshot, receiptId: receipt.receiptId, number: receipt.number, issuedAt: receipt.issuedAt, hash: receipt.hash, verified };
    }
}
