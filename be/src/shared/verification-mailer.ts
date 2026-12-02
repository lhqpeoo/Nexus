import nodemailer from 'nodemailer';
import { lookup } from 'node:dns/promises';
import type { Env } from '../config/env.js';
import type { VerificationMailer } from '../modules/user/types/registration.js';

export class SmtpVerificationMailer implements VerificationMailer {
  constructor(private env: Env) {}
  configured() { return !!(this.env.SMTP_HOST && this.env.SMTP_USER && this.env.SMTP_PASSWORD && this.env.SMTP_FROM); }
  private async transport() {
    if (!this.configured()) throw new Error('SMTP unavailable');
    // Use the OS resolver: direct DNS requests can time out on Windows networks.
    // Resolve on each operation rather than pinning a Gmail IP in configuration.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const resolved = await Promise.race([
      lookup(this.env.SMTP_HOST!, { family: 4 }),
      new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new Error('SMTP DNS timeout')), 10000); }),
    ]).finally(() => { if (timer) clearTimeout(timer); });
    return nodemailer.createTransport({
        host: resolved.address, port: this.env.SMTP_PORT, secure: this.env.SMTP_SECURE,
        requireTLS: !this.env.SMTP_SECURE, auth: { user: this.env.SMTP_USER!, pass: this.env.SMTP_PASSWORD! },
        connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
        tls: { servername: this.env.SMTP_HOST!, rejectUnauthorized: true, minVersion: 'TLSv1.2' }, logger: false, debug: false,
    });
  }
  async verifyConnection() {
    const transport = await this.transport();
    try { await transport.verify(); }
    finally { transport.close(); }
  }
  async send(to: string, code: string, minutes: number) {
    return this.deliver(to, 'Xác minh email tài khoản NEXUS',
      `Mã xác minh tài khoản NEXUS của bạn: ${code}\n\nNhập mã OTP này trên trang xác minh. Mã có hiệu lực ${minutes} phút và chỉ dùng một lần. Không chia sẻ mã này với người khác. Nếu bạn không đăng ký tài khoản, vui lòng bỏ qua email này.`);
  }
  async sendPasswordReset(to: string, code: string, minutes: number) {
    return this.deliver(to, 'Đặt lại mật khẩu tài khoản NEXUS',
      `Mã OTP đặt lại mật khẩu NEXUS của bạn: ${code}\n\nNhập mã này cùng mật khẩu mới trên trang đặt lại mật khẩu. Mã có hiệu lực ${minutes} phút và chỉ dùng một lần. Đây không phải mã xác minh email. Không chia sẻ mã này với người khác. Nếu bạn không yêu cầu đặt lại mật khẩu, vui lòng bỏ qua email này.`);
  }
  private async deliver(to: string, subject: string, text: string) {
    const transport = await this.transport();
    try {
    const result = await transport.sendMail({
      from: this.env.SMTP_FROM, to, subject, text,
      disableFileAccess: true, disableUrlAccess: true,
    });
    if (result.rejected?.length || !result.accepted?.length) throw new Error('SMTP recipient rejected');
    } finally { transport.close(); }
  }
}
