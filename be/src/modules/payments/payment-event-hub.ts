export interface PaymentPaidEvent {
  orderId: string;
  referenceCode: string;
  transactionId?: string;
}

type PaymentListener = (event: PaymentPaidEvent) => void;

export class PaymentEventHub {
  private readonly listeners = new Map<string, Set<PaymentListener>>();

  subscribe(orderId: string, listener: PaymentListener): () => void {
    const listeners = this.listeners.get(orderId) ?? new Set<PaymentListener>();
    listeners.add(listener);
    this.listeners.set(orderId, listeners);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) this.listeners.delete(orderId);
    };
  }

  publish(orderIds: string[], event: Omit<PaymentPaidEvent, 'orderId'>): void {
    for (const orderId of new Set(orderIds)) {
      for (const listener of this.listeners.get(orderId) ?? []) {
        listener({ ...event, orderId });
      }
    }
  }
}
