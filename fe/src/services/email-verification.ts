import type { VerificationChallenge } from '../types/auth';

// Short-lived resend authorization stays in memory, never URL/browser storage.
let context: { username: string; challenge?: VerificationChallenge; message?: string } | undefined;
export function startEmailVerification(username: string, challenge?: VerificationChallenge, message?: string) {
  context = { username, challenge, message };
  window.location.hash = '/verify-email';
}
export function emailVerificationContext() { return context; }
export function clearEmailVerification() { context = undefined; }
