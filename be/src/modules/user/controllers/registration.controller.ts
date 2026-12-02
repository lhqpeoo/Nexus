import type { Request, Response } from 'express';
import { registrationDto, verificationDto, resendVerificationDto } from '../dto/registration.dto.js';
import type { RegistrationService } from '../services/registration.service.js';
import { meta } from './auth.controller.js';

export class RegistrationController {
  constructor(private service: RegistrationService) {}
  register = async (req: Request, res: Response) => {
    const input = registrationDto.parse(req.body);
    res.status(202).json(await this.service.register(input,meta(req,res)));
  };
  verify = async (req: Request, res: Response) => {
    const { username, code } = verificationDto.parse(req.body);
    res.json(await this.service.verify(username,code,meta(req,res)));
  };
  resend = async (req: Request, res: Response) => {
    const input = resendVerificationDto.parse(req.body);
    res.status(202).json('resendToken' in input
      ? await this.service.resendWithChallenge(input.resendToken)
      : await this.service.resend(input.username,input.password));
  };
}
