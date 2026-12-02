import type { PasswordResetStore, PasswordResetTx } from '../src/modules/user/types/password-reset.js';
import { MemoryStore } from './memory-store.js';

interface Otp { id: string; digest: string; tokenHash: string; created: Date; expires: Date; attempts: number; used: boolean; revoked: boolean }
export class PasswordResetMemoryStore implements PasswordResetStore {
  otps: Otp[] = [];
  passwordPolicy = 'STANDARD';
  failAt: 'password' | 'sessions' | 'audit' | 'outbox' | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(public auth: MemoryStore) {}
  transaction<T>(work: (tx: PasswordResetTx) => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      const snapshot = structuredClone({ otps: this.otps, user: this.auth.user, sessions: this.auth.sessions, tokens: this.auth.tokens, audits: this.auth.audits, events: this.auth.events });
      const tx: PasswordResetTx = {
        userByEmail: async email => email === this.auth.user.email ? {
          id: this.auth.user.id, email, passwordHash: this.auth.user.passwordHash,
          active: !this.auth.user.deleted && this.auth.user.status === 'ACTIVE',
          canReset: this.auth.permissions.includes('PROFILE.RESET_PASSWORD'),
        } : null,
        standardPasswordPolicy: async () => this.passwordPolicy === 'STANDARD',
        issue: async (_userId, digest, tokenHash) => {
          const recent = this.otps.filter(o => o.created.getTime() > this.auth.time.getTime() - 3600000);
          if (recent.length >= 5 || recent.some(o => o.created.getTime() > this.auth.time.getTime() - 60000)) return false;
          for (const otp of this.otps) if (!otp.used && !otp.revoked) otp.revoked = true;
          this.otps.push({ id: String(this.otps.length + 1), digest, tokenHash, created: new Date(this.auth.time), expires: new Date(this.auth.time.getTime() + 300000), attempts: 0, used: false, revoked: false });
          return true;
        },
        current: async () => [...this.otps].reverse().find(o => !o.used && !o.revoked && o.expires > this.auth.time && o.attempts < 5) ?? null,
        reject: async id => { const otp = this.otps.find(o => o.id === id)!; otp.attempts++; if (otp.attempts >= 5) otp.revoked = true; },
        complete: async (_userId, passwordHash) => {
          this.auth.user.passwordHash = passwordHash;
          if (this.failAt === 'password') throw new Error('Password update failed');
          for (const otp of this.otps) if (!otp.used && !otp.revoked) otp.used = true;
          for (const session of this.auth.sessions.values()) session.revoked = true;
          for (const token of this.auth.tokens.values()) token.revoked = true;
          if (this.failAt === 'sessions') throw new Error('Revocation failed');
          this.auth.audits.push('PROFILE.RESET_PASSWORD');
          if (this.failAt === 'audit') throw new Error('Audit failed');
          this.auth.events.push('UserPasswordReset');
          if (this.failAt === 'outbox') throw new Error('Outbox failed');
        },
      };
      try { return await work(tx); }
      catch (error) {
        this.otps = snapshot.otps; this.auth.user = snapshot.user; this.auth.sessions = snapshot.sessions;
        this.auth.tokens = snapshot.tokens; this.auth.audits = snapshot.audits; this.auth.events = snapshot.events;
        throw error;
      }
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
}
