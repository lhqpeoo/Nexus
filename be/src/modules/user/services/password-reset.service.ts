import { randomInt, timingSafeEqual } from 'node:crypto';
import { hash } from 'bcryptjs';
import { AppError } from '../../../shared/errors.js';
import { AccessTokens, opaqueToken, tokenHash } from '../../../shared/tokens.js';
import type { RequestMeta } from '../types/auth.js';
import type { ResetPasswordInput } from '../dto/password-reset.dto.js';
import type { PasswordResetStore, PasswordResetMailer } from '../types/password-reset.js';

export const resetRequestMessage = 'Nếu email hợp lệ và tài khoản được phép đặt lại mật khẩu, mã OTP sẽ được gửi. Vui lòng kiểm tra hộp thư và thư rác. Mã có hiệu lực 5 phút.';
const invalidOtp = () => new AppError(400, 'PASSWORD_RESET_INVALID', 'Mã OTP không đúng, đã hết hạn hoặc đã dùng hết lượt thử. Vui lòng dùng mã mới nhất hoặc yêu cầu gửi lại.');

export class PasswordResetService {
  constructor(private store: PasswordResetStore, private mailer: PasswordResetMailer, private tokens: AccessTokens,
    private onDeliveryFailure: () => void = () => undefined) {}

  async request(email: string) {
    if (!this.mailer.configured()) throw new AppError(503, 'EMAIL_NOT_CONFIGURED', 'Chức năng quên mật khẩu tạm thời chưa khả dụng. Vui lòng thử lại sau.');
    const code = randomInt(0, 1000000).toString().padStart(6, '0');
    const recipient = await this.store.transaction(async tx => {
      const user = await tx.userByEmail(email, false);
      if (!user?.active || !user.canReset) return null;
      const issued = await tx.issue(user.id, this.tokens.passwordResetOtpHash(user.id, user.email, user.passwordHash, code), tokenHash(opaqueToken()));
      return issued ? user.email : null;
    });
    if (recipient) {
      // Delivery is outside the transaction. Never disclose whether this address exists,
      // is throttled, or had an SMTP failure. A fresh request is allowed after the cooldown.
      try { await this.mailer.sendPasswordReset(recipient, code, 5); } catch { this.onDeliveryFailure(); }
    }
    return { message: resetRequestMessage };
  }

  async reset(input: ResetPasswordInput, meta: RequestMeta) {
    // Hash before taking SQL locks; DTO enforces the same policy as registration.
    const passwordHash = await hash(input.password, 12);
    const completed = await this.store.transaction(async tx => {
      const user = await tx.userByEmail(input.email, true);
      if (!user?.active || !user.canReset) return false;
      const otp = await tx.current(user.id);
      if (!otp) return false;
      const digest = this.tokens.passwordResetOtpHash(user.id, user.email, user.passwordHash, input.code);
      if (!/^[a-f0-9]{64}$/.test(otp.digest) || !timingSafeEqual(Buffer.from(otp.digest, 'hex'), Buffer.from(digest, 'hex'))) {
        await tx.reject(otp.id);
        return false; // Commit the failed attempt, then report the error outside the transaction.
      }
      if (!await tx.standardPasswordPolicy()) throw new AppError(503, 'PASSWORD_RESET_POLICY_INVALID', 'Cấu hình mật khẩu chưa sẵn sàng. Vui lòng liên hệ quản trị viên.');
      await tx.complete(user.id, passwordHash, meta);
      return true;
    });
    if (!completed) throw invalidOtp();
    return { message: 'Đặt lại mật khẩu thành công. Các phiên đăng nhập cũ đã kết thúc. Vui lòng đăng nhập bằng mật khẩu mới.' };
  }
}
