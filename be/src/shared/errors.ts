export class AppError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export interface VerificationChallenge { resendToken: string; expiresAt: string }
export class EmailNotVerifiedError extends AppError {
  constructor(public challenge: VerificationChallenge) {
    super(403,'EMAIL_NOT_VERIFIED','Bạn cần xác minh email trước khi đăng nhập. Bạn có thể yêu cầu gửi lại email ngay bên dưới.');
  }
}
export const unauthorized = () => new AppError(401, 'SESSION_INVALID', 'Phiên đăng nhập không còn hiệu lực.');
