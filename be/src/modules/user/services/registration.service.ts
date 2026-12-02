import { randomInt } from 'node:crypto';
import { compare, hash } from 'bcryptjs';
import { AppError } from '../../../shared/errors.js';
import { AccessTokens, opaqueToken, tokenHash } from '../../../shared/tokens.js';
import type { RegistrationInput } from '../dto/registration.dto.js';
import type { RequestMeta } from '../types/auth.js';
import type { RegistrationStore, VerificationMailer } from '../types/registration.js';

export interface RegistrationResult { verificationRequired: true; emailDelivery: 'sent' | 'failed' | 'unknown'; message: string; verificationChallenge?: { resendToken: string; expiresAt: string } }
export class RegistrationService {
  private dummyHash = hash(opaqueToken(),12);
  constructor(private store: RegistrationStore, private mailer: VerificationMailer, private tokens: AccessTokens) {}
  private requireMail() {
    if (!this.tokens) throw new AppError(503,'SERVICE_UNAVAILABLE','Verification unavailable');
    if (!this.mailer.configured()) throw new AppError(503,'EMAIL_NOT_CONFIGURED','Đăng ký tạm thời chưa khả dụng vì dịch vụ gửi email chưa được cấu hình.');
  }
  private async send(email: string, raw: string): Promise<RegistrationResult> {

    try {
      await this.mailer.send(email,raw,5);
      return { verificationRequired: true, emailDelivery: 'sent', message: 'Vui lòng kiểm tra hộp thư (cả thư rác) và nhập mã OTP 6 số để xác minh trước khi đăng nhập.' };
    } catch {
      return { verificationRequired: true, emailDelivery: 'failed', message: 'Tài khoản đã được tạo nhưng chưa gửi được email xác minh. Vui lòng dùng chức năng gửi lại email.' };
    }
  }
  async register(input: RegistrationInput, meta: RequestMeta): Promise<RegistrationResult> {
    this.requireMail();
    const passwordHash = await hash(input.password,12);
    const raw = randomInt(0,1000000).toString().padStart(6,'0');
    const { password: _password, confirmPassword: _confirm, ...profile } = input;
    const user = await this.store.transaction(async tx => {
      const policy = await tx.policy();
      if (!policy.allowed) throw new AppError(403,'REGISTRATION_DISABLED','Hệ thống hiện không cho phép tự đăng ký.');
      if (policy.role !== 'BUYER' || policy.passwordPolicy !== 'STANDARD') throw new AppError(503,'REGISTRATION_POLICY_INVALID','Cấu hình đăng ký chưa sẵn sàng. Vui lòng liên hệ quản trị viên.');
      const now = await tx.now();
      if (input.dateOfBirth > now.toISOString().slice(0,10)) throw new AppError(400,'VALIDATION_ERROR','Ngày sinh không được ở tương lai.');
      const created = await tx.createUser(profile,passwordHash,meta);
      await tx.issueToken(created.id,tokenHash(opaqueToken()),5,this.tokens!.emailOtpHash(created.username,raw));
      return created;
    });
    // SMTP is outside the SQL transaction. A failed send can be retried using credentials.
    const result = await this.send(user.email,raw);
    const expiresAt = new Date(Date.now()+300000);
    return { ...result, verificationChallenge: { resendToken: await this.tokens!.issueEmailResend(user.id,user.passwordHash,expiresAt), expiresAt: expiresAt.toISOString() } };
  }
  async verify(username: string, code: string, meta: RequestMeta) {
    if (!this.tokens) throw new AppError(503,'SERVICE_UNAVAILABLE','Verification unavailable');
    const verified = await this.store.transaction(tx => tx.verifyOtp(username,this.tokens!.emailOtpHash(username,code),meta));
    if (!verified) throw new AppError(400,'VERIFICATION_INVALID','Mã OTP không đúng, đã hết hạn hoặc đã dùng hết lượt thử. Vui lòng kiểm tra mã mới nhất hoặc gửi lại OTP.');
    return { message: 'Email đã được xác minh. Bạn có thể đăng nhập.' };
  }
  async resend(username: string, password: string): Promise<RegistrationResult> {
    this.requireMail();
    const raw = randomInt(0,1000000).toString().padStart(6,'0');
    const user = await this.store.transaction(async tx => {
      const candidate = await tx.pendingUser(username);
      const matches = await compare(password,candidate?.passwordHash ?? await this.dummyHash);
      if (!candidate || !matches || !candidate.active || !candidate.verificationRequired || candidate.verified) return null;
      await tx.issueToken(candidate.id,tokenHash(opaqueToken()),5,this.tokens!.emailOtpHash(candidate.username,raw));
      return candidate;
    });
    if (!user) return { verificationRequired: true, emailDelivery: 'unknown', message: 'Nếu thông tin đúng và tài khoản chưa xác minh, email xác minh sẽ được gửi.' };
    const result = await this.send(user.email,raw);
    const expiresAt = new Date(Date.now()+300000);
    const verificationChallenge = { resendToken: await this.tokens!.issueEmailResend(user.id,user.passwordHash,expiresAt), expiresAt: expiresAt.toISOString() };
    if (result.emailDelivery === 'failed') return { ...result, verificationChallenge, message: 'Chưa gửi được email xác minh. Vui lòng thử lại sau.' };
    return { ...result, verificationChallenge, emailDelivery: 'unknown', message: 'Nếu thông tin đúng và tài khoản chưa xác minh, email xác minh sẽ được gửi.' };
  }
  async resendWithChallenge(resendToken: string): Promise<RegistrationResult> {
    if(!this.tokens)throw new AppError(503,'SERVICE_UNAVAILABLE','Dịch vụ tạm thời không khả dụng.');
    const claim = await this.tokens.verifyEmailResend(resendToken);
    this.requireMail();
    const raw = randomInt(0,1000000).toString().padStart(6,'0');
    const user = await this.store.transaction(async tx => {
      const candidate = await tx.pendingUserById(claim.userId);
      if(!candidate || !candidate.active || !candidate.verificationRequired || candidate.verified || !this.tokens!.matchesEmailResend(claim,candidate.passwordHash))
        throw this.tokens!.invalidResend();
      await tx.issueToken(candidate.id,tokenHash(opaqueToken()),5,this.tokens!.emailOtpHash(candidate.username,raw));
      return candidate;
    });
    const result = await this.send(user.email,raw);
    return { ...result,message:result.emailDelivery==='failed'
      ? 'Chưa gửi được email xác minh. Vui lòng thử lại sau.'
      : 'Email xác minh mới đã được gửi. Vui lòng kiểm tra hộp thư và thư rác.' };
  }
}
