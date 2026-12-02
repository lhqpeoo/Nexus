import { request, refreshSession, setSession } from '../api/client';
import type { AuthSession, AuthUser, PortalRole, RegistrationInput, RegistrationResult, PasswordResetInput } from '../types/auth';
export const authService = {
  forgotPassword: (email: string) => request<{ message: string }>('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }),
  resetPassword: (input: PasswordResetInput) => request<{ message: string }>('/auth/reset-password', { method: 'POST', body: JSON.stringify(input) }),
  register: (input: RegistrationInput) => request<RegistrationResult>('/auth/register', { method: 'POST', body: JSON.stringify(input) }),
  verifyEmail: (username: string, code: string) => request<{ message: string }>('/auth/verify-email', { method: 'POST', body: JSON.stringify({ username, code }) }),
  resendVerification: (username: string, password: string) => request<RegistrationResult>('/auth/resend-verification', { method: 'POST', body: JSON.stringify({ username, password }) }),
  resendVerificationWithChallenge: (resendToken: string) => request<RegistrationResult>('/auth/resend-verification', { method:'POST',body:JSON.stringify({resendToken}) }),
  async login(username: string, password: string) {
    const session = await request<AuthSession>('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) });
    setSession(session); return session;
  },
  refresh: refreshSession,
  me: (signal?: AbortSignal) => request<{user: AuthUser; sessionExpiresAt: string}>('/auth/me', { signal }, true),
  portal: (role: PortalRole, signal?: AbortSignal) => request<{role: PortalRole; user: AuthUser; dataStatus: 'NOT_CONNECTED'}>(`/auth/portals/${role}`, { signal }, true),
  switchRole: (roleCode: string) => request<{ user: AuthUser; sessionExpiresAt: string }>('/auth/switch-role', {
    method: 'POST',
    body: JSON.stringify({ roleCode }),
  }, true),
  async logout() {
    try {
      await request<void>('/auth/logout', { method: 'POST', body: '{}' }, true);
    } catch (err) {
      console.warn('Logout error ignored:', err);
    } finally {
      setSession(null);
    }
  }
};
