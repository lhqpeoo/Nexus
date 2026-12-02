import type { Request, Response } from 'express';
import { AppError } from '../../shared/errors.js';
import { z } from 'zod';
import { bearer } from '../user/controllers/auth.controller.js';
import type { AuthService } from '../user/services/auth.service.js';
import type { VietQrPaymentService } from './vietqr-payment-service.js';

type RequestWithRawBody = Request & { rawBody?: Buffer };

const createQrDto = z.object({
  orderId: z.string().trim().regex(/^\d+$/).optional(),
  orderIds: z.array(z.string().trim().regex(/^\d+$/)).min(1).max(30).superRefine((ids, context) => {
    if (new Set(ids).size !== ids.length) {
      context.addIssue({ code: 'custom', message: 'Mỗi đơn hàng chỉ được gửi một lần.' });
    }
  }).optional(),
}).strict().refine(value => Boolean(value.orderId) !== Boolean(value.orderIds), {
  message: 'Cần gửi orderId hoặc orderIds.',
});
const mockSuccessDto = z.object({ orderId: z.string().trim().regex(/^\d+$/) }).strict();

function envelope<T>(res: Response, data: T, statusCode = 200) {
  return {
    statusCode,
    message: 'Success',
    data,
    timestamp: new Date().toISOString(),
    traceId: String(res.locals.traceId ?? ''),
  };
}

export class VietQrPaymentController {
  constructor(
    private readonly auth: AuthService,
    private readonly service: VietQrPaymentService,
  ) {}

  private async buyer(req: Request) {
    const { user } = await this.auth.authenticate(bearer(req));
    if (!user.roles.includes('BUYER')) {
      throw new AppError(403, 'ROLE_DENIED', 'Chỉ tài khoản người mua mới có thể thanh toán đơn hàng.');
    }
    return user;
  }

  createQr = async (req: Request, res: Response) => {
    const user = await this.buyer(req);
    const input = createQrDto.parse(req.body);
    const orderIds = input.orderIds ?? input.orderId!;
    const { streamTicket, ...payment } = await this.service.createQr(user.id, orderIds);
    res.cookie(this.streamCookieName(payment.orderId), streamTicket, {
      httpOnly: true,
      sameSite: 'strict',
      secure: this.service.streamCookieSecure,
      path: this.streamCookiePath(payment.orderId),
      maxAge: 15 * 60 * 1000,
    });
    res.status(201).json(envelope(res, payment, 201));
  };

  checkStatus = async (req: Request, res: Response) => {
    const user = await this.buyer(req);
    const rawOrderId = req.params.orderId;
    const orderId = typeof rawOrderId === 'string' ? rawOrderId : '';
    res.json(envelope(res, await this.service.checkStatus(user.id, orderId)));
  };

  mockSuccess = async (req: Request, res: Response) => {
    const user = await this.buyer(req);
    const { orderId } = mockSuccessDto.parse(req.body);
    await this.service.mockSuccess(user.id, orderId);
    res.status(200).json(envelope(res, { accepted: true }));
  };

  webhook = async (req: RequestWithRawBody, res: Response) => {
    if (!req.rawBody) throw new AppError(400, 'PAYMENT_WEBHOOK_BODY_MISSING', 'Không đọc được nội dung webhook.');
    await this.service.receiveWebhook(req.rawBody, req.get('x-nexus-signature'), req.body);
    res.json(envelope(res, { accepted: true }));
  };

  sepayWebhook = async (req: RequestWithRawBody, res: Response) => {
    if (!req.rawBody) throw new AppError(400, 'PAYMENT_WEBHOOK_BODY_MISSING', 'Không đọc được nội dung webhook.');
    const result = await this.service.receiveSepayWebhook(req.get('authorization'), req.rawBody, req.body);
    res.json(envelope(res, result));
  };

  stream = async (req: Request, res: Response) => {
    const rawOrderId = req.params.orderId;
    const orderId = typeof rawOrderId === 'string' ? rawOrderId : '';
    const cookieName = this.streamCookieName(orderId);
    const streamTicket = req.cookies?.[cookieName];
    const userId = this.service.validateStreamTicket(streamTicket, orderId);
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    let closed = false;
    let fallbackInFlight = false;
    let heartbeat: NodeJS.Timeout | undefined;
    let fallback: NodeJS.Timeout | undefined;
    let unsubscribe: () => void = () => {};
    const cleanup = () => {
      if (heartbeat) clearInterval(heartbeat);
      if (fallback) clearInterval(fallback);
      unsubscribe();
    };
    const close = () => {
      if (closed) return;
      closed = true;
      cleanup();
      if (!res.writableEnded) res.end();
    };
    const send = (event: string, data: unknown) => {
      if (closed || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    const sendPaid = (event: { orderId: string; referenceCode: string; transactionId?: string }) => {
      send('paid', event);
      close();
    };
    const checkForPayment = async () => {
      if (closed || fallbackInFlight) return;
      fallbackInFlight = true;
      try {
        const status = await this.service.checkStatus(userId, orderId);
        if (status.status === 'SUCCEEDED') {
          sendPaid({ orderId, referenceCode: `NEXUS${orderId}` });
        } else if (status.status !== 'PENDING') {
          send(status.status.toLowerCase(), { orderId, status: status.status });
          close();
        }
      } catch {
        send('payment-error', { message: 'Chưa thể kiểm tra trạng thái; kết nối sẽ tiếp tục chờ webhook.' });
      } finally {
        fallbackInFlight = false;
      }
    };

    unsubscribe = this.service.subscribeToPayment(orderId, sendPaid);
    heartbeat = setInterval(() => {
      if (!closed && !res.writableEnded) res.write(': ping\n\n');
    }, 15_000);
    if (this.service.shouldRunSseFallback) {
      fallback = setInterval(() => { void checkForPayment(); }, 3500);
    }
    res.on('close', cleanup);
    void checkForPayment();
  };

  private streamCookieName(orderId: string): string {
    return `nexus_vietqr_stream_${orderId}`;
  }

  private streamCookiePath(orderId: string): string {
    return `/api/v1/payments/vietqr/${encodeURIComponent(orderId)}/stream`;
  }
}
