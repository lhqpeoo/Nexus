import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import type { AuthService } from '../user/services/auth.service.js';
import { bearer, meta, refreshCookie } from '../user/controllers/auth.controller.js';
import { profileUpdateDto, changePasswordDto, submitRatingDto } from './profile-dto.js';
import type { ProfileService } from './profile-service.js';
import { parseRatingForm } from './profile-rating-images.js';

export class ProfileController {
  constructor(private auth: AuthService, private service: ProfileService, private secure: boolean) {}
  private async actor(req: Request) {
    const identity = await this.auth.authenticate(bearer(req));
    return { userId: identity.user.id, sessionId: identity.sessionId };
  }
  private send(res: Response, data: unknown, message: string, statusCode = 200) {
    res.status(statusCode).json({ statusCode, message, data, timestamp: new Date().toISOString(), traceId: res.locals.traceId });
  }
  get = async (req: Request, res: Response) => {
    this.send(res, await this.service.get(await this.actor(req)), 'Đã tải thông tin tài khoản.');
  };
  update = async (req: Request, res: Response) => {
    const actor = await this.actor(req);
    const profile = await this.service.update(actor, profileUpdateDto.parse(req.body), meta(req, res));
    this.send(res, profile, 'Đã cập nhật hồ sơ.');
  };
  changePassword = async (req: Request, res: Response) => {
    const actor = await this.actor(req);
    await this.service.changePassword(actor, changePasswordDto.parse(req.body), meta(req, res));
    res.clearCookie(refreshCookie, { httpOnly: true, secure: this.secure, sameSite: 'strict', path: '/api/v1/auth' });
    this.send(res, null, 'Đổi mật khẩu thành công. Vui lòng đăng nhập lại.');
  };
  reputation = async (req: Request, res: Response) => {
    const actor = await this.actor(req);
    const roleRaw = typeof req.query.role === 'string' ? req.query.role.toUpperCase() : undefined;
    const roleHint = roleRaw === 'SELLER' ? 'SELLER' : roleRaw === 'BUYER' ? 'BUYER' : undefined;
    this.send(res, await this.service.reputation(actor, roleHint), 'Đã tải thông tin uy tín.');
  };
  authenticateRating = async (req: Request, res: Response, next: NextFunction) => {
    res.locals.ratingActor = await this.actor(req);
    next();
  };
  submitRating = async (req: Request, res: Response) => {
    const { input, images } = Buffer.isBuffer(req.body)
      ? await parseRatingForm(req.body, req.get('content-type') ?? '')
      : { input: req.body, images: [] };
    const result = await this.service.submitRating(res.locals.ratingActor, submitRatingDto.parse(input), meta(req, res), images);
    this.send(res, result, 'Đã gửi đánh giá thành công.', 201);
  };
  ratingImage = async (req: Request, res: Response) => {
    const actor = await this.actor(req);
    const image = await this.service.ratingImage(actor, z.uuid().parse(req.params.imageId));
    res.type(image.contentType).send(image.bytes);
  };
}
