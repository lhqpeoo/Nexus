import type { RequestMeta } from './auth.js';

export interface PasswordResetUser {
  id: string;
  email: string;
  passwordHash: string;
  active: boolean;
  canReset: boolean;
}

export interface PasswordResetOtp { id: string; digest: string; attempts: number }

export interface PasswordResetTx {
  // Reset locks existing sessions before the account, matching auth's session -> user order.
  userByEmail(email: string, lockSessions: boolean): Promise<PasswordResetUser | null>;
  standardPasswordPolicy(): Promise<boolean>;
  issue(userId: string, digest: string, tokenHash: string): Promise<boolean>;
  current(userId: string): Promise<PasswordResetOtp | null>;
  reject(otpId: string): Promise<void>;
  complete(userId: string, passwordHash: string, meta: RequestMeta): Promise<void>;
}

export interface PasswordResetStore {
  transaction<T>(work: (tx: PasswordResetTx) => Promise<T>): Promise<T>;
}

export interface PasswordResetMailer {
  configured(): boolean;
  sendPasswordReset(to: string, code: string, minutes: number): Promise<void>;
}
