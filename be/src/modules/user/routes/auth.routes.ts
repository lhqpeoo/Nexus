import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AuthController } from '../controllers/auth.controller.js';
import type { AuthService } from '../services/auth.service.js';
import type { RegistrationService } from '../services/registration.service.js';
import { RegistrationController } from '../controllers/registration.controller.js';
import type { PasswordResetService } from '../services/password-reset.service.js';
import { PasswordResetController } from '../controllers/password-reset.controller.js';
export function authRouter(service: AuthService, secure: boolean, registration?: RegistrationService, passwordReset?: PasswordResetService) {
  const router = Router();
  const controller = new AuthController(service, secure);
  const limiter = rateLimit({ windowMs: 15 * 60000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ code: 'RATE_LIMITED', message: 'Quá nhiều yêu cầu. Vui lòng thử lại sau.', traceId: res.locals.traceId }) });
  router.post('/login', limiter, controller.login);
  router.post('/refresh', controller.refresh);
  router.post('/logout', controller.logout);
  router.post('/switch-role', controller.switchRole);
  router.get('/me', controller.me);
  router.get('/portals/:role', controller.portal);
  if (passwordReset) {
    const reset = new PasswordResetController(passwordReset);
    const resetLimit = rateLimit({ windowMs: 15 * 60000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false,
      handler: (_req, res) => res.status(429).json({ code: 'RATE_LIMITED', message: 'Quá nhiều yêu cầu đặt lại mật khẩu. Vui lòng thử lại sau.', traceId: res.locals.traceId }) });
    router.post('/forgot-password', resetLimit, reset.request);
    router.post('/reset-password', resetLimit, reset.reset);
  }
  if (registration) {
    const signup = new RegistrationController(registration);
    const signupLimit = rateLimit({ windowMs: 15 * 60000, limit: 5, standardHeaders: 'draft-8', legacyHeaders: false,
      handler: (_req,res) => res.status(429).json({ code: 'RATE_LIMITED', message: 'Quá nhiều yêu cầu đăng ký hoặc gửi email. Vui lòng thử lại sau.', traceId: res.locals.traceId }) });
    router.post('/register', signupLimit, signup.register);
    router.post('/verify-email', limiter, signup.verify);
    router.post('/resend-verification', signupLimit, signup.resend);
  }
  return router;
}
