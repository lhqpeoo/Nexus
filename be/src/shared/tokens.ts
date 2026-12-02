import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { AppError, unauthorized } from './errors.js';
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
export const opaqueToken = () => randomBytes(32).toString('base64url');
export class AccessTokens {
  private key: Uint8Array;
  constructor(secret: string) { this.key = new TextEncoder().encode(secret); }
  emailOtpHash(username: string, code: string) {
    return createHmac('sha256',this.key).update(`email-otp:${username.trim().toLowerCase()}:${code}`).digest('hex');
  }
  passwordResetOtpHash(userId: string, email: string, passwordHash: string, code: string) {
    return createHmac('sha256', this.key)
      .update(JSON.stringify(['password-reset-otp', userId, email.trim().toLowerCase(), passwordHash, code])).digest('hex');
  }
  private resendProof(userId: string, passwordHash: string) {
    return createHmac('sha256',this.key).update(`email-resend:${userId}:${passwordHash}`).digest('base64url');
  }
  async issueEmailResend(userId: string, passwordHash: string, expiresAt: Date) {
    return new SignJWT({ proof: this.resendProof(userId,passwordHash) })
      .setProtectedHeader({ alg:'HS256',typ:'nexus-email-resend+jwt' }).setSubject(userId)
      .setIssuer('nexus').setAudience('nexus-email-resend').setIssuedAt()
      .setExpirationTime(Math.floor(expiresAt.getTime()/1000)).sign(this.key);
  }
  async verifyEmailResend(token: string) {
    try {
      const { payload } = await jwtVerify(token,this.key,{ algorithms:['HS256'],issuer:'nexus',audience:'nexus-email-resend',typ:'nexus-email-resend+jwt',requiredClaims:['exp','iat','sub','proof'],maxTokenAge:300 });
      if(typeof payload.sub!=='string' || !/^\d+$/.test(payload.sub) || typeof payload.proof!=='string' || !/^[A-Za-z0-9_-]{43}$/.test(payload.proof))throw new Error('Invalid resend claims');
      return { userId:payload.sub,proof:payload.proof };
    } catch { throw this.invalidResend(); }
  }
  matchesEmailResend(claim: {userId:string;proof:string}, passwordHash: string) {
    return timingSafeEqual(Buffer.from(claim.proof,'base64url'),Buffer.from(this.resendProof(claim.userId,passwordHash),'base64url'));
  }
  invalidResend() { return new AppError(401,'RESEND_CHALLENGE_INVALID','Lượt yêu cầu gửi lại đã hết hạn hoặc không còn hợp lệ. Vui lòng đăng nhập lại để tiếp tục.'); }
  async issue(userId: string, sessionId: string, expiresAt: Date) {
    return new SignJWT({ sid: sessionId }).setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(userId).setIssuer('nexus').setAudience('nexus-web').setIssuedAt()
      .setExpirationTime(Math.floor(expiresAt.getTime() / 1000)).sign(this.key);
  }
  async verify(token: string) {
    try {
      const { payload } = await jwtVerify(token, this.key, { algorithms: ['HS256'], issuer: 'nexus', audience: 'nexus-web', requiredClaims: ['exp', 'iat', 'sub', 'sid'] });
      if (typeof payload.sub !== 'string' || !/^\d+$/.test(payload.sub) || typeof payload.sid !== 'string' || !/^\d+$/.test(payload.sid)) throw unauthorized();
      return { userId: payload.sub, sessionId: payload.sid };
    } catch { throw unauthorized(); }
  }
}
