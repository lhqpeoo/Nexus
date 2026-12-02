// Only email/cooldown UX state, in memory. Never keep OTPs/passwords in URL or storage.
let recovery: { email: string; retryAt: number; message: string } | null = null;
export function passwordResetContext() { return recovery; }
export function rememberPasswordReset(email: string, message: string) {
  recovery = { email, message, retryAt: Date.now() + 60000 };
}
export function clearPasswordReset() { recovery = null; }
