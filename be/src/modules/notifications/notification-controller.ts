import type { Request, Response } from 'express';
import { z } from 'zod';
import { bearer } from '../user/controllers/auth.controller.js';
import type { AuthService } from '../user/services/auth.service.js';
import type { NotificationService } from './notification-service.js';

const notificationIdDto = z.string()
  .regex(/^[1-9]\d{0,18}$/)
  .refine(value => BigInt(value) <= 9223372036854775807n);

export class NotificationController {
  constructor(
    private readonly auth: AuthService,
    private readonly service: NotificationService,
  ) {}

  private async userId(req: Request): Promise<string> {
    const { user } = await this.auth.authenticate(bearer(req));
    return user.id;
  }

  private send(res: Response, data: unknown, message: string) {
    res.json({
      statusCode: 200,
      message,
      data,
      timestamp: new Date().toISOString(),
      traceId: res.locals.traceId,
    });
  }

  list = async (req: Request, res: Response) => {
    this.send(res, await this.service.list(await this.userId(req)), 'Đã tải thông báo.');
  };

  markRead = async (req: Request, res: Response) => {
    const userId = await this.userId(req);
    const notificationId = notificationIdDto.parse(req.params.id);
    this.send(res, await this.service.markRead(userId, notificationId), 'Đã đánh dấu thông báo đã đọc.');
  };

  markAllRead = async (req: Request, res: Response) => {
    const count = await this.service.markAllRead(await this.userId(req));
    this.send(res, { updatedCount: count }, 'Đã đánh dấu tất cả thông báo đã đọc.');
  };
}
