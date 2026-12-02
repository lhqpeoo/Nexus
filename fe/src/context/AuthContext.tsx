import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError, setSession as setClientSession } from '../api/client';
import { getSharedRefreshPromise } from '../api/api-client';
import { navigateToPath } from '../components/ui/RouterShim';
import { authService } from '../services/auth.service';
import type { AuthSession } from '../types/auth';

interface AuthContextValue {
  session: AuthSession | null;
  loading: boolean;
  error: string;
  expired: boolean;
  login: (username: string, password: string) => Promise<void>;
  switchRole: (roleCode: string) => Promise<void>;
  logout: () => Promise<void>;
  retry: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const ACTIVITY_SYNC_MS = 30_000;
const activityEvents = ['pointerdown', 'keydown', 'wheel'] as const;

function normalizeSession(next: AuthSession | null): AuthSession | null {
  if (!next) return null;
  const roles = Array.isArray(next.user.roles) ? next.user.roles : [];
  const { permissions, ...userWithoutPermissions } = next.user;
  return {
    ...next,
    user: {
      ...userWithoutPermissions,
      roles,
      ...(Array.isArray(permissions) ? { permissions } : {}),
    },
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSessionState] = useState<AuthSession | null>(null);
  const sessionRef = useRef<AuthSession | null>(null);
  const setSession = useCallback((next: AuthSession | null) => {
    const normalized = normalizeSession(next);
    sessionRef.current = normalized;
    setSessionState(normalized);
  }, []);
  const roleSwitchInProgress = useRef(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expired, setExpired] = useState(false);

  const retry = useCallback(async () => {
    if (sessionStorage.getItem('nexus:logged_out') === '1') {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      setSession(await authService.refresh());
      setExpired(false);
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) {
        setError(e instanceof Error ? e.message : 'Không tải được phiên đăng nhập.');
      }
    } finally {
      setLoading(false);
    }
  }, [setSession]);

  useEffect(() => {
    const onExpired = () => {
      if (sessionRef.current) setExpired(true);
      setSession(null);
    };
    const onSession = (event: Event) => setSession((event as CustomEvent<AuthSession>).detail);
    window.addEventListener('nexus:expired', onExpired);
    window.addEventListener('nexus:session', onSession);
    void retry();
    return () => {
      window.removeEventListener('nexus:expired', onExpired);
      window.removeEventListener('nexus:session', onSession);
    };
  }, [retry, setSession]);

  const sessionExpiresAt = session?.sessionExpiresAt;
  useEffect(() => {
    if (!sessionExpiresAt) return;
    const timer = window.setTimeout(async () => {
      if (sessionRef.current?.sessionExpiresAt !== sessionExpiresAt || sessionStorage.getItem('nexus:logged_out') === '1') return;
      try {
        // Another tab may have extended the session since this tab last fetched it.
        const restored = await authService.refresh();
        if (Date.parse(restored.sessionExpiresAt) > Date.now()) return;
      } catch {
        // A session past its last confirmed deadline cannot be used offline.
      }
      if (sessionRef.current?.sessionExpiresAt === sessionExpiresAt) {
        setClientSession(null);
        setSession(null);
        setExpired(true);
      }
    }, Math.max(0, Date.parse(sessionExpiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [sessionExpiresAt, setSession]);

  const signedIn = Boolean(session);
  useEffect(() => {
    if (!signedIn) return;
    let timer: number | undefined;
    let activityAt: number | undefined;
    let nextSyncAt = 0;
    let syncing = false;
    let disposed = false;

    function scheduleActivity() {
      if (disposed || syncing || activityAt === undefined || !sessionRef.current) return;
      const now = Date.now();
      const remaining = Date.parse(sessionRef.current.sessionExpiresAt) - now;
      if (timer !== undefined && remaining > ACTIVITY_SYNC_MS) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(sendActivity, remaining <= ACTIVITY_SYNC_MS ? 0 : Math.max(0, nextSyncAt - now));
    }

    function sendActivity() {
      timer = undefined;
      if (activityAt === undefined || !sessionRef.current || sessionStorage.getItem('nexus:logged_out') === '1') return;
      if (roleSwitchInProgress.current) {
        timer = window.setTimeout(sendActivity, 500);
        return;
      }
      const lastActivity = activityAt;
      activityAt = undefined;
      nextSyncAt = Date.now() + ACTIVITY_SYNC_MS;
      syncing = true;
      void authService.refresh(lastActivity).catch(() => undefined).finally(() => {
        syncing = false;
        scheduleActivity();
      });
    }

    function trackActivity(event: Event) {
      if (!event.isTrusted || document.visibilityState !== 'visible' || !sessionRef.current) return;
      activityAt = Date.now();
      scheduleActivity();
    }

    for (const event of activityEvents) window.addEventListener(event, trackActivity, { capture: true, passive: true });
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      for (const event of activityEvents) window.removeEventListener(event, trackActivity, true);
    };
  }, [signedIn]);

  async function login(username: string, password: string) {
    sessionStorage.removeItem('nexus:logged_out');
    const next = await authService.login(username, password);
    setSession(next);
    setExpired(false);
    setError('');
  }

  const switchRole = useCallback(async (roleCode: string) => {
    roleSwitchInProgress.current = true;
    try {
      await getSharedRefreshPromise();
      const current = sessionRef.current;
      if (!current) throw new Error('Bạn chưa đăng nhập.');
      const result = await authService.switchRole(roleCode);
      if (sessionRef.current?.accessToken !== current.accessToken) {
        throw new Error('Phiên đăng nhập đã thay đổi. Vui lòng thử lại.');
      }
      setSession({
        ...current,
        user: result.user,
        sessionExpiresAt: result.sessionExpiresAt,
      });
    } finally {
      roleSwitchInProgress.current = false;
    }
  }, [setSession]);

  async function logout() {
    sessionStorage.setItem('nexus:logged_out', '1');
    window.dispatchEvent(new Event('nexus:logout'));
    try {
      await authService.logout();
    } catch (e) {
      console.warn('Backend logout failed, clearing local session anyway:', e);
    } finally {
      setClientSession(null);
      setSession(null);
      setExpired(false);
      navigateToPath('/login');
    }
  }

  return <AuthContext.Provider value={{ session, loading, error, expired, login, switchRole, logout, retry }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider required');
  return value;
}
