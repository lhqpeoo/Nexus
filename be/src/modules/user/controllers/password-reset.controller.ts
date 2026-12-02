import type { Request, Response } from 'express';
import { forgotPasswordDto, resetPasswordDto } from '../dto/password-reset.dto.js';
import type { PasswordResetService } from '../services/password-reset.service.js';
import { meta } from './auth.controller.js';

export class PasswordResetController {
  constructor(private service: PasswordResetService) {}
  request = async (req: Request, res: Response) => {
    const input = forgotPasswordDto.parse(req.body);
    res.status(202).json(await this.service.request(input.email));
  };
  reset = async (req: Request, res: Response) => {
    const input = resetPasswordDto.parse(req.body);
    res.json(await this.service.reset(input, meta(req, res)));
  };
}
