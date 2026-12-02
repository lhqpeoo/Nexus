export interface Principal { id: string; username: string; name: string; email: string; roles: string[]; availableRoles: string[]; activeRole: string | null; permissions: string[] }
export interface UserRow { id: string; username: string; name: string; email: string; passwordHash: string; status: string; deleted: boolean; failed: number; lockedUntil: Date | null; emailVerificationRequired?: boolean; emailVerified?: boolean }
export interface SessionRow { id: string; userId: string; activeRoleId: string | null; expiresAt: Date; revoked: boolean }
export interface RefreshRow { id: string; userId: string; sessionId: string; expiresAt: Date; revoked: boolean }
export interface Policy { sessionMinutes: number; accessMinutes: number; maxAttempts: number }
export interface RequestMeta { ip: string; userAgent: string; traceId: string }
export interface ActiveRoleRow { id: string; code: string }
export interface NewSession { userId: string; activeRoleId: string; sessionHash: string; refreshHash: string; expiresAt: Date; meta: RequestMeta }
export type AuthEvent = 'UserLoggedIn' | 'UserLoggedOut' | 'UserRoleSwitched';
export interface AuthTx {
  now(): Promise<Date>;
  policy(): Promise<Policy>;
  userByUsername(username: string): Promise<UserRow | null>;
  userById(id: string, lock?: boolean): Promise<UserRow | null>;
  eligibleRoles(userId: string): Promise<ActiveRoleRow[]>;
  principal(user: UserRow, activeRoleId: string | null): Promise<Principal>;
  failedLogin(user: UserRow, maxAttempts: number, lockMinutes: number): Promise<void>;
  loginAttempt(userId: string | null, username: string, success: boolean, reason: string | null, meta: RequestMeta): Promise<void>;
  newSession(input: NewSession): Promise<string>;
  session(id: string, lock?: boolean): Promise<SessionRow | null>;
  setActiveRole(sessionId: string, activeRoleId: string): Promise<void>;
  extendSession(sessionId: string, expiresAt: Date): Promise<void>;
  refresh(hash: string): Promise<RefreshRow | null>;
  rotate(oldId: string, session: SessionRow, hash: string, meta: RequestMeta): Promise<void>;
  revoke(sessionId: string): Promise<void>;
  audit(userId: string, action: string, sessionId: string, meta: RequestMeta, event?: AuthEvent, eventData?: Record<string, string>): Promise<void>;
}
export interface AuthStore {
  transaction<T>(work: (tx: AuthTx) => Promise<T>, readOnly?: boolean): Promise<T>;
  refreshSession(hash: string): Promise<string | null>;
}
