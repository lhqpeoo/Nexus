import type { Request, Response } from 'express';
import { AppError } from '../../shared/errors.js';
import { bearer } from '../user/controllers/auth.controller.js';
import type { AuthService } from '../user/services/auth.service.js';
import { notificationIdDto, notificationQueryDto, preferencesDto } from './seller-notification-dto.js';
import type { SellerNotificationService } from './seller-notification-service.js';

export class SellerNotificationController {
  constructor(private auth: AuthService, private service: SellerNotificationService) {}
  private async actor(req: Request, permission = 'NOTIFICATION.VIEW') {
    const { user } = await this.auth.authenticate(bearer(req));
    if (!user.roles.includes('SELLER') || !user.permissions.includes(permission))
      throw new AppError(403, 'NOTIFICATION_FORBIDDEN', 'Bạn không có quyền sử dụng thông báo Seller.');
    return user;
  }
  private send(res: Response, data: unknown) {
    res.json({ statusCode: 200, message: 'Success', data, timestamp: new Date().toISOString(), traceId: res.locals.traceId });
  }
  list = async (req: Request, res: Response) => {
    const user = await this.actor(req);
    this.send(res, await this.service.list(user.id, notificationQueryDto.parse(req.query)));
  };
  summary = async (req: Request, res: Response) => { const user = await this.actor(req); this.send(res, await this.service.summary(user.id)); };
  detail = async (req: Request, res: Response) => {
    const user = await this.actor(req);
    this.send(res, await this.service.detail(user.id, notificationIdDto.parse(req.params.notificationId)));
  };
  read = async (req: Request, res: Response) => {
    const user = await this.actor(req);
    this.send(res, await this.service.markRead(user.id, notificationIdDto.parse(req.params.notificationId)));
  };
  readAll = async (req: Request, res: Response) => { const user = await this.actor(req); this.send(res, await this.service.markRead(user.id)); };
  settings = async (req: Request, res: Response) => {
    const user = await this.actor(req);
    this.send(res, await this.service.settings(user.id, user.permissions.includes('NOTIFICATION.MANAGE_PREFERENCE')));
  };
  saveSettings = async (req: Request, res: Response) => {
    const user = await this.actor(req, 'NOTIFICATION.MANAGE_PREFERENCE');
    this.send(res, await this.service.saveSettings(user.id, preferencesDto.parse(req.body).preferences));
  };
  events = async (req: Request, res: Response) => {
    const user = await this.actor(req);
    const first = await this.service.summary(user.id);
    res.status(200).set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    let closed = false, busy = false, version = first.version;
    const send = (data: typeof first) => { if (!closed) res.write(`event: notifications:update\ndata: ${JSON.stringify(data)}\n\n`); };
    send(first);
    const timer = setInterval(() => {
      if (closed || busy) return;
      busy = true;
      void (async () => {
        await this.actor(req); // Session revocation and permission changes also close an open stream.
        const summary = await this.service.summary(user.id);
        if (summary.version !== version) { version = summary.version; send(summary); }
        else if (!closed) res.write(': heartbeat\n\n');
      })().catch(() => res.end()).finally(() => { busy = false; });
    }, 1000);
    const lifetime = setTimeout(() => res.end(), 60_000);
    res.on('close', () => { closed = true; clearInterval(timer); clearTimeout(lifetime); });
  };
}
