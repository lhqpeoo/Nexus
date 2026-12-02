export const portalRoles = ['ADMIN', 'BUYER', 'SELLER', 'SUPPORT'] as const;
export type PortalRole = typeof portalRoles[number];
export interface AuthUser { id: string; username: string; name: string; email: string; roles: string[]; availableRoles?: string[]; activeRole?: string | null; permissions?: string[] }
export interface AuthSession { user: AuthUser; accessToken: string; accessExpiresAt: string; sessionExpiresAt: string }
export interface VerificationChallenge { resendToken: string; expiresAt: string }
export interface RegistrationInput {
  username: string; name: string; email: string; phone: string; identityNumber: string;
  gender: 'MALE' | 'FEMALE' | 'OTHER' | 'UNSPECIFIED'; dateOfBirth: string; address: string;
  password: string; confirmPassword: string;
}
export interface RegistrationResult { verificationRequired: true; emailDelivery: 'sent' | 'failed' | 'unknown'; message: string; verificationChallenge?: VerificationChallenge }
export interface PasswordResetInput { email: string; code: string; password: string; confirmPassword: string }
export const roleLabels: Record<PortalRole, string> = { ADMIN: 'Quản trị viên', BUYER: 'Người mua', SELLER: 'Người bán', SUPPORT: 'Nhân viên hỗ trợ' };
export function isPortalRole(value: string): value is PortalRole { return portalRoles.some(role => role === value); }
export function hasRole(user: AuthUser | null | undefined, role: PortalRole): boolean {
  return Boolean(user?.roles?.includes(role));
}
