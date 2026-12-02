import type { RegistrationInput } from '../dto/registration.dto.js';
import type { RequestMeta } from './auth.js';

export interface RegistrationUser {
  id: string; username: string; email: string; passwordHash: string; active: boolean;
  verificationRequired: boolean; verified: boolean;
}
export interface RegistrationPolicy { allowed: boolean; role: string; passwordPolicy: string }
export interface RegistrationTx {
  now(): Promise<Date>;
  policy(): Promise<RegistrationPolicy>;
  createUser(input: Omit<RegistrationInput, 'password' | 'confirmPassword'>, passwordHash: string, meta: RequestMeta): Promise<RegistrationUser>;
  pendingUser(username: string): Promise<RegistrationUser | null>;
  pendingUserById(userId: string): Promise<RegistrationUser | null>;
  issueToken(userId: string, digest: string, minutes: number, otpDigest: string): Promise<void>;
  verifyOtp(username: string, otpDigest: string, meta: RequestMeta): Promise<boolean>;
}
export interface RegistrationStore { transaction<T>(work: (tx: RegistrationTx) => Promise<T>): Promise<T> }
export interface VerificationMailer {
  configured(): boolean;
  send(to: string, code: string, minutes: number): Promise<void>;
}
