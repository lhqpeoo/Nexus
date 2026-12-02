import { AppError } from '../../shared/errors.js';
import { wholeVnd } from '../../shared/utils/numeric-parser.js';
import type { RequestMeta } from '../user/types/auth.js';
import type { CartRow, CartSku, CartSnapshot, CartStore, CartTx } from './cart-types.js';

export type CartOperation = { kind: 'get' | 'validate' } | { kind: 'add'; skuId: string; quantity: number } |
  { kind: 'update'; itemId: string; quantity: number } | { kind: 'remove'; itemId: string };

export class CartService {
  constructor(private store: CartStore) {}
  private validateSku(sku: CartSku | null, quantity: number): asserts sku is CartSku {
    if (!sku) throw new AppError(404, 'SKU_NOT_FOUND', 'Không tìm thấy sản phẩm.');
    if (!sku.active) throw new AppError(409, 'SKU_UNAVAILABLE', 'Sản phẩm hiện không còn được bán.');
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 2147483647)
      throw new AppError(400, 'INVALID_QUANTITY', 'Số lượng không hợp lệ.');
    if (quantity > sku.maxQuantity) throw new AppError(409, 'INSUFFICIENT_STOCK', `Chỉ còn tối đa ${sku.maxQuantity} sản phẩm.`);
    wholeVnd(sku.unitPrice);
  }
  private async snapshot(tx: CartTx, userId: string, row: CartRow): Promise<CartSnapshot> {
    const lines = await tx.lines(userId, row.cartId);
    const revision = Number(row.revision);
    if (row.currency !== 'VND' || !Number.isSafeInteger(revision)) throw new Error('Unsupported cart currency or revision');
    const items = lines.map(({ active, ...line }) => {
      const availability = !active ? 'UNAVAILABLE' as const : line.maxQuantity === 0 ? 'OUT_OF_STOCK' as const : 'AVAILABLE' as const;
      const unitPrice = wholeVnd(line.unitPrice).toString();
      const unavailableReason = !active ? 'Sản phẩm hiện không còn được bán.' : line.maxQuantity === 0 ? 'Sản phẩm tạm hết hàng.' : line.quantity > line.maxQuantity ? `Chỉ còn tối đa ${line.maxQuantity} sản phẩm.` : null;
      return { ...line, unitPrice, availability, unavailableReason, lineTotal: (BigInt(unitPrice)*BigInt(line.quantity)).toString() };
    });
    const subtotal = items.reduce((sum, line) => sum+BigInt(line.lineTotal),0n).toString();
    return { cartId: row.cartId, revision, currency: 'VND', items, itemCount: items.length,
      totalQuantity: items.reduce((sum,line)=>sum+line.quantity,0), subtotal, tax:null, discount:null,
      shippingFee:null, totalAmount:subtotal, checkoutAllowed:items.length>0 && items.every(item=>!item.unavailableReason) };
  }
  async execute(userId: string, operation: CartOperation, meta: RequestMeta): Promise<CartSnapshot> {
    return this.store.transaction(async tx => {
      await tx.lockUser(userId);
      const days = await tx.expirationDays();
      if (!Number.isSafeInteger(days) || days < 1 || days > 365) throw new Error('Invalid cart policy');
      let cart = await tx.activeCart(userId);
      if (cart?.expired) {
        await tx.expire(cart.cartId);
        await tx.event(userId,cart.cartId,'CartExpired',meta);
        cart = null;
      }
      if (!cart) {
        cart = await tx.create(userId,days);
        await tx.event(userId,cart.cartId,'CartCreated',meta);
      }
      if (operation.kind === 'add') {
        const sku = await tx.sku(operation.skuId);
        const existing = (await tx.lines(userId, cart.cartId)).find(line=>line.skuId === operation.skuId);
        const quantity = (existing?.quantity ?? 0)+operation.quantity;
        this.validateSku(sku,quantity);
        await tx.upsert(cart.cartId,operation.skuId,quantity,sku.unitPrice);
        await tx.event(userId,cart.cartId,'CartItemAdded',meta);
      } else if (operation.kind === 'update') {
        const item = await tx.item(userId,cart.cartId,operation.itemId);
        if (!item) throw new AppError(404,'CART_ITEM_NOT_FOUND','Sản phẩm không còn trong giỏ hàng của bạn.');
        const sku = await tx.sku(item.skuId);
        this.validateSku(sku,operation.quantity);
        await tx.upsert(cart.cartId,item.skuId,operation.quantity,sku.unitPrice);
        await tx.event(userId,cart.cartId,'CartItemUpdated',meta);
      } else if (operation.kind === 'remove') {
        const item = await tx.item(userId,cart.cartId,operation.itemId);
        if (item) {
          await tx.remove(cart.cartId,operation.itemId);
          await tx.event(userId,cart.cartId,'CartItemRemoved',meta);
        }
      }
      return this.snapshot(tx,userId,await tx.touch(cart.cartId,days));
    });
  }
}
