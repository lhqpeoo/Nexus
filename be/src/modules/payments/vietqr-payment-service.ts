import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Pool } from 'pg';
import { VietQR } from 'vietqr';
import { z } from 'zod';
import { AppError } from '../../shared/errors.js';
import type { CheckoutService } from '../checkout/checkout-service.js';
import { PaymentEventHub, type PaymentPaidEvent } from './payment-event-hub.js';

const orderIdDto = z.string().trim().regex(/^\d+$/);
const orderIdsDto = z.array(orderIdDto).min(1).max(30).superRefine((ids, context) => {
  if (new Set(ids).size !== ids.length) {
    context.addIssue({ code: 'custom', message: 'Mỗi đơn hàng chỉ được gửi một lần.' });
  }
});
const webhookDto = z.object({
  eventId: z.string().trim().min(1).max(200),
  transferContent: z.string().trim().min(1).max(120),
  amount: z.number().int().positive().safe(),
  providerReference: z.string().trim().regex(/^[A-Za-z0-9._-]{1,200}$/).optional(),
}).strict();
const generatedQrDto = z.object({
  data: z.object({
    code: z.literal('00'),
    data: z.object({
      qrCode: z.string().min(1),
      qrDataURL: z.string().startsWith('data:image/svg+xml'),
    }),
  }),
});

export interface VietQrConfig {
  bankId?: string;
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
  sepayApiToken?: string;
  sepayWebhookApiKey?: string;
}

const streamTicketLifetimeMs = 15 * 60 * 1000;

const sepayTransactionSchema = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  transaction_id: z.union([z.string(), z.number()]).optional(),
  reference_number: z.union([z.string(), z.number()]).optional(),
  amount_in: z.union([z.string(), z.number()]),
  transaction_content: z.string(),
}).passthrough();
const sepayResponseSchema = z.object({
  transactions: z.array(sepayTransactionSchema),
}).passthrough();
const sepayWebhookSchema = z.object({
  transferType: z.string().min(1).max(20),
  transferAmount: z.union([z.string(), z.number()]),
  content: z.string().max(1000),
  referenceCode: z.union([z.string(), z.number()]).optional(),
  id: z.union([z.string(), z.number()]),
}).passthrough();
type SepayTransaction = z.infer<typeof sepayTransactionSchema>;

interface PaymentRow {
  payment_id: string;
  order_id: string;
  buyer_id: string;
  amount: string;
  payment_status: string;
  order_status: string;
  idempotency_key?: string;
  group_amount?: string;
  group_status?: 'PENDING' | 'PAID' | 'FAILED' | 'EXPIRED' | 'REVIEW';
  group_transfer_content?: string | null;
  transfer_content: string | null;
  expires_at: Date | string | null;
  paid_at: Date | string | null;
}

function toIso(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function paymentStatus(row: PaymentRow): 'PENDING' | 'PAID' | 'FAILED' | 'EXPIRED' | 'REVIEW' {
  if (row.order_status === 'PAYMENT_REVIEW') return 'REVIEW';
  if (row.payment_status === 'SUCCEEDED' || row.payment_status === 'PAID' || row.order_status === 'PAID') return 'PAID';
  if (row.payment_status === 'FAILED' || row.order_status === 'PAYMENT_FAILED') return 'FAILED';
  if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) return 'EXPIRED';
  return 'PENDING';
}

export class VietQrPaymentService {
  private readonly vietQr = new VietQR();
  private readonly paymentEvents = new PaymentEventHub();
  private readonly streamTickets = new Map<string, { userId: string; orderId: string; expiresAt: number }>();
  private sepayCache: { expiresAt: number; transactions: SepayTransaction[] } | null = null;
  private sepayRequest: Promise<SepayTransaction[]> | null = null;

  constructor(
    private readonly pool: Pool,
    private readonly checkout: CheckoutService,
    private readonly config: VietQrConfig,
    private readonly nodeEnv: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  get streamCookieSecure(): boolean {
    return this.nodeEnv === 'production';
  }

  get shouldRunSseFallback(): boolean {
    return this.nodeEnv === 'development' && Boolean(this.config.sepayApiToken);
  }

  issueStreamTicket(userId: string, orderId: string): string {
    const now = Date.now();
    for (const [ticket, value] of this.streamTickets) {
      if (value.expiresAt <= now) this.streamTickets.delete(ticket);
    }
    const ticket = randomUUID().replace(/-/g, '');
    this.streamTickets.set(ticket, { userId, orderId, expiresAt: now + streamTicketLifetimeMs });
    return ticket;
  }

  validateStreamTicket(ticket: string | undefined, orderId: string): string {
    const value = ticket ? this.streamTickets.get(ticket) : undefined;
    if (!value || value.expiresAt <= Date.now() || value.orderId !== orderId) {
      throw new AppError(401, 'PAYMENT_STREAM_UNAUTHORIZED', 'Phiên theo dõi thanh toán không hợp lệ hoặc đã hết hạn.');
    }
    return value.userId;
  }

  subscribeToPayment(orderId: string, listener: (event: PaymentPaidEvent) => void): () => void {
    return this.paymentEvents.subscribe(orderId, listener);
  }

  async createQr(userId: string, rawOrderIds: string | string[]) {
    const orderIds = orderIdsDto.parse(Array.isArray(rawOrderIds) ? rawOrderIds : [rawOrderIds]);
    if (!this.config.bankId || !this.config.bankName || !this.config.accountNumber || !this.config.accountName) {
      throw new AppError(503, 'VIETQR_NOT_CONFIGURED', 'Thông tin tài khoản VietQR chưa được cấu hình.');
    }

    const requested = await this.pool.query<PaymentRow>(
      `SELECT pay.payment_id::text, ord.order_id::text, ord.buyer_id::text,
              pay.amount::text, pay.status AS payment_status, ord.status AS order_status,
              ord.idempotency_key, pay.transfer_content, pay.expires_at, pay.paid_at
       FROM public.orders ord
       JOIN public.payments pay ON pay.order_id = ord.order_id
       WHERE ord.order_id = ANY($1::bigint[]) AND ord.buyer_id = $2::bigint
         AND pay.payment_method = 'VIETQR'
       ORDER BY ord.order_id, pay.payment_id DESC`,
      [orderIds, userId],
    );
    const checkoutKey = requested.rows[0]?.idempotency_key;
    if (requested.rows.length !== orderIds.length || !checkoutKey ||
      requested.rows.some(row => row.idempotency_key !== checkoutKey)) {
      throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Không tìm thấy các đơn hàng VietQR thuộc cùng một checkout.');
    }

    const group = await this.pool.query<PaymentRow>(
      `SELECT pay.payment_id::text, ord.order_id::text, ord.buyer_id::text,
              pay.amount::text,
              (SELECT SUM(group_order.total_amount)::text
               FROM public.orders group_order
               WHERE group_order.buyer_id = ord.buyer_id
                 AND group_order.idempotency_key = ord.idempotency_key) AS group_amount,
              pay.status AS payment_status, ord.status AS order_status, ord.idempotency_key,
              pay.transfer_content, pay.expires_at, pay.paid_at
       FROM public.orders ord
       JOIN public.payments pay ON pay.order_id = ord.order_id
       WHERE ord.buyer_id = $1::bigint AND ord.idempotency_key = $2
         AND pay.payment_method = 'VIETQR'
       ORDER BY ord.order_id, pay.payment_id DESC`,
      [userId, checkoutKey],
    );
    const groupOrderIds = [...new Set(group.rows.map(row => row.order_id))];
    if (groupOrderIds.length !== orderIds.length || orderIds.some(id => !groupOrderIds.includes(id))) {
      throw new AppError(400, 'PAYMENT_GROUP_INCOMPLETE', 'Cần gửi đủ các đơn hàng thuộc checkout để tạo mã thanh toán chung.');
    }
    if (group.rows.some(row => row.payment_status !== 'PENDING' || row.order_status !== 'PENDING_PAYMENT')) {
      throw new AppError(409, 'PAYMENT_NOT_PENDING', 'Một hoặc nhiều đơn hàng không còn ở trạng thái chờ thanh toán.');
    }
    const payment = group.rows[0];
    if (!payment) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Không tìm thấy giao dịch VietQR đang chờ thanh toán.');
    const content = `NEXUS${payment.order_id}`;
    const updated = await this.pool.query<PaymentRow>(
      `UPDATE public.payments
       SET transfer_content = COALESCE(transfer_content, $2),
           expires_at = COALESCE(expires_at, NOW() + INTERVAL '15 minutes'),
           updated_at = NOW()
       WHERE payment_id = $1::bigint
       RETURNING payment_id::text, order_id::text, amount::text,
                 status AS payment_status, transfer_content, expires_at, paid_at`,
      [payment.payment_id, content],
    );
    const qrPayment = updated.rows[0] ?? payment;
    if (paymentStatus({ ...payment, expires_at: qrPayment.expires_at ?? payment.expires_at }) === 'EXPIRED') {
      throw new AppError(410, 'PAYMENT_EXPIRED', 'Mã thanh toán đã hết hạn. Vui lòng tạo đơn hàng mới.');
    }

    const amount = Number(payment.group_amount ?? payment.amount);
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 9_999_999_999_999) {
      throw new AppError(409, 'PAYMENT_AMOUNT_INVALID', 'Số tiền thanh toán VietQR không hợp lệ.');
    }

    const generatedQr = await this.vietQr.genQRCodeBase64({
      bank: this.config.bankId,
      accountName: this.config.accountName,
      accountNumber: this.config.accountNumber,
      amount: String(amount),
      memo: qrPayment.transfer_content ?? content,
      media: 'svg',
    });
    const qrResult = generatedQrDto.safeParse(generatedQr);
    if (!qrResult.success) {
      throw new AppError(503, 'VIETQR_GENERATION_FAILED', 'Thông tin cấu hình VietQR không hợp lệ để tạo mã.');
    }

    return {
      orderId: payment.order_id,
      orderIds: groupOrderIds,
      paymentId: payment.payment_id,
      amount,
      currency: 'VND' as const,
      bankName: this.config.bankName,
      accountNumber: this.config.accountNumber,
      accountName: this.config.accountName,
      transferContent: qrPayment.transfer_content ?? content,
      qrCode: qrResult.data.data.data.qrCode,
      qrUrl: qrResult.data.data.data.qrDataURL,
      expiresAt: toIso(qrPayment.expires_at ?? payment.expires_at),
      streamTicket: this.issueStreamTicket(userId, payment.order_id),
    };
  }

  async checkStatus(userId: string, rawOrderId: string) {
    const orderId = orderIdDto.parse(rawOrderId);
    const result = await this.pool.query<PaymentRow>(
      `SELECT pay.payment_id::text, ord.order_id::text, ord.buyer_id::text,
              (SELECT SUM(group_order.total_amount)::text
               FROM public.orders group_order
               WHERE group_order.buyer_id = ord.buyer_id
                 AND group_order.idempotency_key = ord.idempotency_key) AS group_amount,
              (SELECT CASE
                 WHEN bool_or(group_order.status = 'PAYMENT_REVIEW') THEN 'REVIEW'
                 WHEN bool_and(group_payment.status IN ('SUCCEEDED', 'PAID') OR group_order.status = 'PAID') THEN 'PAID'
                 WHEN bool_or(group_payment.status = 'FAILED' OR group_order.status = 'PAYMENT_FAILED') THEN 'FAILED'
                 WHEN bool_or(group_payment.expires_at <= NOW()) THEN 'EXPIRED'
                 ELSE 'PENDING'
               END
               FROM public.orders group_order
               JOIN public.payments group_payment ON group_payment.order_id = group_order.order_id
               WHERE group_order.buyer_id = ord.buyer_id
                 AND group_order.idempotency_key = ord.idempotency_key
                 AND group_payment.payment_method = 'VIETQR') AS group_status,
              COALESCE(
                (SELECT group_payment.transfer_content
                 FROM public.orders group_order
                 JOIN public.payments group_payment ON group_payment.order_id = group_order.order_id
                 WHERE group_order.buyer_id = ord.buyer_id
                   AND group_order.idempotency_key = ord.idempotency_key
                   AND group_payment.payment_method = 'VIETQR'
                 ORDER BY group_order.order_id, group_payment.payment_id
                 LIMIT 1),
                (SELECT 'NEXUS' || MIN(group_order.order_id)::text
                 FROM public.orders group_order
                 WHERE group_order.buyer_id = ord.buyer_id
                   AND group_order.idempotency_key = ord.idempotency_key)
              ) AS group_transfer_content,
              pay.amount::text, pay.status AS payment_status, ord.status AS order_status,
              ord.idempotency_key, pay.transfer_content, pay.expires_at, pay.paid_at
       FROM public.orders ord
       JOIN LATERAL (
         SELECT * FROM public.payments WHERE order_id = ord.order_id
         ORDER BY payment_id DESC LIMIT 1
       ) pay ON true
       WHERE ord.order_id = $1::bigint AND ord.buyer_id = $2::bigint
         AND pay.payment_method = 'VIETQR'
       LIMIT 1`,
      [orderId, userId],
    );
    const payment = result.rows[0];
    if (!payment) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Không tìm thấy giao dịch VietQR.');
    const currentStatus = payment.group_status ?? paymentStatus(payment);
    if (currentStatus === 'PAID') {
      return {
        orderId,
        status: 'SUCCEEDED' as const,
        amount: Number(payment.group_amount ?? payment.amount),
        paidAt: toIso(payment.paid_at),
        expiresAt: toIso(payment.expires_at),
      };
    }

    if (currentStatus === 'PENDING' && this.config.sepayApiToken) {
      const expectedAmount = Number(payment.group_amount ?? payment.amount);
      const reference = payment.group_transfer_content ?? payment.transfer_content ?? `NEXUS${payment.order_id}`;
      const transactions = await this.getSepayTransactions();
      const matchedTransaction = transactions.find(transaction =>
        Number(transaction.amount_in) >= expectedAmount &&
        transaction.transaction_content.toLocaleUpperCase().includes(reference.toLocaleUpperCase()),
      );
      if (matchedTransaction) {
        const transactionId = matchedTransaction.id ?? matchedTransaction.transaction_id ?? matchedTransaction.reference_number;
        const transactionReference = transactionId === undefined ? '' : String(transactionId).trim();
        if (!transactionReference || transactionReference.length > 120 || !/^[A-Za-z0-9._:-]+$/.test(transactionReference)) {
          throw new AppError(502, 'SEPAY_TRANSACTION_ID_MISSING', 'Giao dịch SePay khớp nhưng thiếu mã giao dịch.');
        }
        await this.applySepayPayment(payment, transactionReference, reference);
        return {
          orderId,
          status: 'SUCCEEDED' as const,
          amount: expectedAmount,
          paidAt: new Date().toISOString(),
          expiresAt: toIso(payment.expires_at),
        };
      }
    }

    return {
      orderId,
      status: currentStatus,
      amount: Number(payment.group_amount ?? payment.amount),
      paidAt: toIso(payment.paid_at),
      expiresAt: toIso(payment.expires_at),
    };
  }

  private async getSepayTransactions(): Promise<SepayTransaction[]> {
    if (this.sepayCache && this.sepayCache.expiresAt > Date.now()) {
      return this.sepayCache.transactions;
    }
    if (this.sepayRequest) return this.sepayRequest;
    const token = this.config.sepayApiToken;
    if (!token) return [];

    this.sepayRequest = (async () => {
      let response: Response;
      try {
        response = await this.fetcher('https://my.sepay.vn/userapi/transactions/list?limit=20', {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
          signal: AbortSignal.timeout(8000),
        });
      } catch {
        throw new AppError(502, 'SEPAY_UNAVAILABLE', 'Không thể kết nối dịch vụ xác nhận thanh toán.');
      }
      if (!response.ok) {
        throw new AppError(502, 'SEPAY_REQUEST_FAILED', 'SePay không thể trả danh sách giao dịch.');
      }
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new AppError(502, 'SEPAY_RESPONSE_INVALID', 'SePay trả dữ liệu giao dịch không hợp lệ.');
      }
      const parsed = sepayResponseSchema.safeParse(payload);
      if (!parsed.success) {
        throw new AppError(502, 'SEPAY_RESPONSE_INVALID', 'SePay trả dữ liệu giao dịch không hợp lệ.');
      }
      this.sepayCache = { expiresAt: Date.now() + 2000, transactions: parsed.data.transactions };
      return parsed.data.transactions;
    })();

    try {
      return await this.sepayRequest;
    } finally {
      this.sepayRequest = null;
    }
  }

  async receiveSepayWebhook(authorization: string | undefined, rawBody: Buffer, body: unknown) {
    this.verifySepayAuthorization(authorization);
    const parsed = sepayWebhookSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(400, 'SEPAY_WEBHOOK_INVALID', 'Dữ liệu webhook SePay không hợp lệ.');
    }
    const input = parsed.data;
    await this.pool.query(
      'INSERT INTO public.payment_logs (gateway, raw_data) VALUES ($1, $2::jsonb)',
      ['SEPAY', JSON.stringify({ ...input, rawBody: rawBody.toString('utf8') })],
    );
    if (input.transferType.toLowerCase() !== 'in') return { accepted: true, matched: false };

    const match = input.content.match(/NEXUS\d+/i);
    if (!match) return { accepted: true, matched: false };
    const referenceCode = match[0].toUpperCase();
    const orderId = referenceCode.slice('NEXUS'.length);
    const result = await this.pool.query<PaymentRow>(
      `SELECT pay.payment_id::text, ord.order_id::text, ord.buyer_id::text,
              pay.amount::text, pay.status AS payment_status, ord.status AS order_status,
              ord.idempotency_key, pay.transfer_content, pay.expires_at, pay.paid_at,
              (SELECT SUM(group_order.total_amount)::text
               FROM public.orders group_order
               WHERE group_order.buyer_id = ord.buyer_id
                 AND group_order.idempotency_key = ord.idempotency_key) AS group_amount,
              COALESCE(
                (SELECT group_payment.transfer_content
                 FROM public.orders group_order
                 JOIN public.payments group_payment ON group_payment.order_id = group_order.order_id
                 WHERE group_order.buyer_id = ord.buyer_id
                   AND group_order.idempotency_key = ord.idempotency_key
                   AND group_payment.payment_method = 'VIETQR'
                 ORDER BY group_order.order_id, group_payment.payment_id
                 LIMIT 1),
                (SELECT 'NEXUS' || MIN(group_order.order_id)::text
                 FROM public.orders group_order
                 WHERE group_order.buyer_id = ord.buyer_id
                   AND group_order.idempotency_key = ord.idempotency_key)
              ) AS group_transfer_content
       FROM public.orders ord
       JOIN LATERAL (
         SELECT * FROM public.payments
         WHERE order_id = ord.order_id AND payment_method = 'VIETQR'
         ORDER BY payment_id DESC LIMIT 1
       ) pay ON true
       WHERE ord.order_id = $1::bigint
       LIMIT 1`,
      [orderId],
    );
    const payment = result.rows[0];
    if (!payment || !payment.idempotency_key || payment.group_transfer_content?.toUpperCase() !== referenceCode) {
      return { accepted: true, matched: false };
    }
    const expectedAmount = Number(payment.group_amount ?? payment.amount);
    const transferAmount = Number(input.transferAmount);
    if (!Number.isSafeInteger(expectedAmount) || expectedAmount <= 0 ||
      !Number.isFinite(transferAmount) || transferAmount < expectedAmount) {
      return { accepted: true, matched: false };
    }
    const transactionId = String(input.id);
    if (!transactionId.trim() || transactionId.length > 120 || !/^[A-Za-z0-9._:-]+$/.test(transactionId)) {
      throw new AppError(400, 'SEPAY_TRANSACTION_ID_INVALID', 'Mã giao dịch SePay không hợp lệ.');
    }
    await this.applySepayPayment(payment, transactionId, referenceCode);
    return { accepted: true, matched: true };
  }

  private verifySepayAuthorization(authorization: string | undefined): void {
    const expectedToken = this.config.sepayWebhookApiKey ?? this.config.sepayApiToken;
    if (!expectedToken) {
      throw new AppError(503, 'SEPAY_WEBHOOK_NOT_CONFIGURED', 'Xác thực webhook SePay chưa được cấu hình.');
    }
    const providedToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
    const expected = Buffer.from(expectedToken);
    const provided = Buffer.from(providedToken ?? '');
    if (!providedToken || expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
      throw new AppError(401, 'SEPAY_WEBHOOK_UNAUTHORIZED', 'Webhook SePay không được xác thực.');
    }
  }

  private sepayEventId(transactionId: string, paymentId: string): string {
    return `sepay:${transactionId}:${paymentId}`;
  }

  private async applySepayPayment(payment: PaymentRow, transactionId: string, referenceCode: string): Promise<void> {
    const groupResult = await this.pool.query<PaymentRow>(
      `SELECT pay.payment_id::text, ord.order_id::text, ord.buyer_id::text,
              pay.status AS payment_status, ord.status AS order_status, ord.idempotency_key,
              pay.amount::text, pay.transfer_content, pay.expires_at, pay.paid_at
       FROM public.orders ord
       JOIN public.payments pay ON pay.order_id = ord.order_id
       WHERE ord.buyer_id = $1::bigint AND ord.idempotency_key = $2
         AND pay.payment_method = 'VIETQR'
       ORDER BY ord.order_id, pay.payment_id`,
      [payment.buyer_id, payment.idempotency_key],
    );
    let applied = false;
    for (const groupPayment of groupResult.rows) {
      if (groupPayment.payment_status !== 'PENDING') continue;
      const eventId = this.sepayEventId(transactionId, groupPayment.payment_id);
      const existing = await this.pool.query(
        'SELECT 1 FROM public.payment_callbacks WHERE provider = $1 AND provider_event_id = $2 LIMIT 1',
        ['VIETQR', eventId],
      );
      if (existing.rowCount) continue;
      await this.checkout.applyVerifiedProviderPayment({
        eventId,
        paymentId: groupPayment.payment_id,
        orderId: groupPayment.order_id,
        provider: 'VIETQR',
        providerReference: transactionId,
      });
      applied = true;
    }
    if (applied) {
      this.paymentEvents.publish(groupResult.rows.map(row => row.order_id), {
        referenceCode,
        transactionId,
      });
    }
  }

  async receiveWebhook(rawBody: Buffer, signature: string | undefined, body: unknown): Promise<void> {
    let rawData: unknown;
    try {
      rawData = JSON.parse(rawBody.toString('utf8')) as unknown;
    } catch {
      rawData = { invalidJson: true };
    }
    await this.pool.query(
      'INSERT INTO public.payment_logs (gateway, raw_data) VALUES ($1, $2::jsonb)',
      ['VIETQR', JSON.stringify(rawData)],
    );

    const input = webhookDto.parse(body);
    this.checkout.verifyPaymentCallbackSignature(rawBody, signature);
    const result = await this.pool.query<PaymentRow>(
      `WITH matched AS (
         SELECT pay.payment_id::text, ord.order_id::text, ord.buyer_id::text,
                (SELECT SUM(group_order.total_amount)::text
                 FROM public.orders group_order
                 WHERE group_order.buyer_id = ord.buyer_id
                   AND group_order.idempotency_key = ord.idempotency_key) AS group_amount,
                pay.amount::text, pay.status AS payment_status, ord.status AS order_status,
                ord.idempotency_key, pay.transfer_content, pay.expires_at, pay.paid_at
         FROM public.payments pay
         JOIN public.orders ord ON ord.order_id = pay.order_id
         WHERE pay.transfer_content = $1 AND pay.payment_method = 'VIETQR'
       )
       SELECT * FROM matched
       WHERE group_amount::numeric = $2::numeric
       ORDER BY payment_id DESC
       LIMIT 1`,
      [input.transferContent, input.amount],
    );
    const payment = result.rows[0];
    if (!payment || !payment.idempotency_key) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Không tìm thấy giao dịch khớp nội dung và số tiền.');
    await this.applyGroupCallback(payment, input.eventId, 'SUCCEEDED', input.providerReference, false, rawBody, signature);
  }

  async mockSuccess(userId: string, rawOrderId: string): Promise<void> {
    if (this.nodeEnv !== 'development') {
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy API.');
    }
    const orderId = orderIdDto.parse(rawOrderId);
    const result = await this.pool.query<PaymentRow>(
      `SELECT pay.payment_id::text, ord.order_id::text, ord.buyer_id::text,
              (SELECT SUM(group_order.total_amount)::text
               FROM public.orders group_order
               WHERE group_order.buyer_id = ord.buyer_id
                 AND group_order.idempotency_key = ord.idempotency_key) AS group_amount,
              pay.amount::text, pay.status AS payment_status, ord.status AS order_status,
              ord.idempotency_key, pay.transfer_content, pay.expires_at, pay.paid_at
       FROM public.payments pay
       JOIN public.orders ord ON ord.order_id = pay.order_id
       WHERE ord.order_id = $1::bigint AND ord.buyer_id = $2::bigint
         AND pay.payment_method = 'VIETQR'
       ORDER BY pay.payment_id DESC
       LIMIT 1`,
      [orderId, userId],
    );
    const payment = result.rows[0];
    if (!payment) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Không tìm thấy giao dịch VietQR.');
    if (!payment.idempotency_key) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Không tìm thấy giao dịch VietQR.');
    const eventId = `dev-${randomUUID()}`;
    const providerReference = `DEV-${randomUUID()}`;
    await this.pool.query(
      'INSERT INTO public.payment_logs (gateway, raw_data) VALUES ($1, $2::jsonb)',
      ['VIETQR_TEST', JSON.stringify({ eventId, orderId: payment.order_id, status: 'SUCCEEDED' })],
    );
    await this.applyGroupCallback(payment, eventId, 'SUCCEEDED', providerReference, true);
  }

  private async applyGroupCallback(
    payment: PaymentRow,
    eventId: string,
    status: 'SUCCEEDED' | 'FAILED',
    providerReference?: string,
    development = false,
    rawBody?: Buffer,
    signature?: string,
  ): Promise<void> {
    if (!payment.idempotency_key || !payment.buyer_id) {
      throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Không tìm thấy nhóm giao dịch VietQR.');
    }
    const group = await this.pool.query<PaymentRow>(
      `SELECT pay.payment_id::text, ord.order_id::text, ord.buyer_id::text,
              pay.status AS payment_status, ord.status AS order_status, ord.idempotency_key,
              pay.amount::text, pay.transfer_content, pay.expires_at, pay.paid_at
       FROM public.orders ord
       JOIN public.payments pay ON pay.order_id = ord.order_id
       WHERE ord.buyer_id = $1::bigint AND ord.idempotency_key = $2
         AND pay.payment_method = 'VIETQR'
       ORDER BY ord.order_id, pay.payment_id`,
      [payment.buyer_id, payment.idempotency_key],
    );
    const pending = group.rows.filter(row => row.payment_status === 'PENDING');
    if (pending.length === 0) {
      const terminalStatuses = group.rows.map(paymentStatus);
      if (terminalStatuses.length > 0 && terminalStatuses.every(current =>
        status === 'SUCCEEDED' ? current === 'PAID' || current === 'REVIEW' : current === 'FAILED',
      )) return;
      throw new AppError(409, 'PAYMENT_NOT_PENDING', 'Giao dịch không còn ở trạng thái chờ thanh toán.');
    }
    for (const orderPayment of pending) {
      const callbackEventId = createHash('sha256')
        .update(`${eventId}:${orderPayment.payment_id}`)
        .digest('hex');
      const callback = {
        eventId: callbackEventId,
        paymentId: orderPayment.payment_id,
        orderId: orderPayment.order_id,
        provider: 'VIETQR' as const,
        status,
        ...(providerReference ? { providerReference } : {}),
      };
      if (development) await this.checkout.applyDevelopmentPayment(callback);
      else {
        if (!rawBody) throw new AppError(400, 'PAYMENT_WEBHOOK_BODY_MISSING', 'Không đọc được nội dung webhook.');
        await this.checkout.applyPaymentCallback(callback, rawBody, signature);
      }
    }
    if (status === 'SUCCEEDED') {
      this.paymentEvents.publish(group.rows.map(row => row.order_id), {
        referenceCode: payment.transfer_content ?? `NEXUS${group.rows[0]?.order_id ?? payment.order_id}`,
        ...(providerReference ? { transactionId: providerReference } : {}),
      });
    }
  }
}
