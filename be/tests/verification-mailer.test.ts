import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readEnv } from '../src/config/env.js';
import { SmtpVerificationMailer } from '../src/shared/verification-mailer.js';

const smtp = vi.hoisted(() => ({ sendMail: vi.fn(), createTransport: vi.fn(), lookup: vi.fn(), close: vi.fn(), verify: vi.fn() }));
vi.mock('nodemailer', () => ({ default: { createTransport: smtp.createTransport } }));
vi.mock('node:dns/promises', () => ({ lookup: smtp.lookup }));
const base = { JWT_SECRET:'test-secret-'.repeat(6) };
const credentials = { SMTP_HOST:'smtp.example.invalid', SMTP_USER:'test-user', SMTP_PASSWORD:'test-only-password', SMTP_FROM:'nexus@example.invalid' };
beforeEach(() => {
  smtp.createTransport.mockReset().mockReturnValue({ sendMail: smtp.sendMail, close: smtp.close, verify: smtp.verify });
  smtp.sendMail.mockReset();smtp.close.mockReset();smtp.verify.mockReset().mockResolvedValue(true);
  smtp.lookup.mockReset().mockResolvedValue({ address:'192.0.2.1',family:4 });
});

describe('Verification SMTP adapter', () => {
  it('sends a distinct password-reset OTP without changing verification messages', async () => {
    const mailer = new SmtpVerificationMailer(readEnv({ ...base,...credentials }));
    smtp.sendMail.mockResolvedValue({ accepted:['buyer@example.invalid'],rejected:[] });
    await mailer.sendPasswordReset('buyer@example.invalid','012345',5);
    expect(smtp.sendMail).toHaveBeenCalledWith(expect.objectContaining({
      subject:'Đặt lại mật khẩu tài khoản NEXUS', text:expect.stringContaining('012345'),disableFileAccess:true,disableUrlAccess:true,
    }));
    expect(smtp.sendMail.mock.calls[0][0].text).toContain('5 phút');
    expect(smtp.sendMail.mock.calls[0][0].text).toContain('Đây không phải mã xác minh email');
    expect(smtp.close).toHaveBeenCalledOnce();
  });
  it('does not create a transport or claim delivery without SMTP configuration', async () => {
    const mailer = new SmtpVerificationMailer(readEnv(base));
    expect(mailer.configured()).toBe(false); expect(smtp.createTransport).not.toHaveBeenCalled();
    await expect(mailer.send('buyer@example.invalid','https://example.invalid/#/verify-email',30)).rejects.toThrow('SMTP unavailable');
  });
  it('requires verified TLS and sends a bounded plain-text message with the verification link', async () => {
    const mailer = new SmtpVerificationMailer(readEnv({ ...base,...credentials }));
    smtp.sendMail.mockResolvedValue({ accepted:['buyer@example.invalid'], rejected:[] });
    await mailer.send('buyer@example.invalid','012345',30);
    expect(smtp.lookup).toHaveBeenCalledWith(credentials.SMTP_HOST,{family:4});
    expect(smtp.createTransport).toHaveBeenCalledWith(expect.objectContaining({ host:'192.0.2.1',secure:false,requireTLS:true,connectionTimeout:10000,socketTimeout:15000,tls:{ servername:credentials.SMTP_HOST,rejectUnauthorized:true,minVersion:'TLSv1.2' },debug:false,logger:false }));
    expect(smtp.sendMail).toHaveBeenCalledWith(expect.objectContaining({ to:'buyer@example.invalid',from:credentials.SMTP_FROM,text:expect.stringContaining('012345'),disableFileAccess:true,disableUrlAccess:true }));
  });
  it('supports implicit TLS on port 465 and checks readiness without sending email', async () => {
    await new SmtpVerificationMailer(readEnv({ ...base,...credentials,SMTP_PORT:'465',SMTP_SECURE:'true' })).verifyConnection();
    expect(smtp.createTransport).toHaveBeenCalledWith(expect.objectContaining({ port:465,secure:true,requireTLS:false }));
    expect(smtp.verify).toHaveBeenCalledOnce();expect(smtp.sendMail).not.toHaveBeenCalled();expect(smtp.close).toHaveBeenCalledOnce();
  });
  it('rejects unaccepted messages and propagates transport failure for the service to handle', async () => {
    const mailer = new SmtpVerificationMailer(readEnv({ ...base,...credentials }));
    smtp.sendMail.mockResolvedValueOnce({ accepted:[],rejected:['buyer@example.invalid'] }).mockRejectedValueOnce(new Error('SMTP failure'));
    await expect(mailer.send('buyer@example.invalid','https://example.invalid/',30)).rejects.toThrow('SMTP recipient rejected');
    await expect(mailer.send('buyer@example.invalid','https://example.invalid/',30)).rejects.toThrow('SMTP failure');
    expect(smtp.close).toHaveBeenCalledTimes(2);
  });
  it('does not attempt delivery when OS DNS lookup fails', async () => {
    smtp.lookup.mockRejectedValueOnce(new Error('DNS failure'));
    const mailer = new SmtpVerificationMailer(readEnv({ ...base,...credentials }));
    await expect(mailer.send('buyer@example.invalid','https://example.invalid/',30)).rejects.toThrow('DNS failure');
    expect(smtp.createTransport).not.toHaveBeenCalled();expect(smtp.sendMail).not.toHaveBeenCalled();
  });
});
