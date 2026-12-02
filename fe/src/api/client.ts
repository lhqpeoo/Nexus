import type { AuthSession, VerificationChallenge } from '../types/auth';
import {
  apiClient,
  ApiError,
  clearSession,
  getAccessToken,
  getSessionGeneration,
  getSharedRefreshPromise,
  normalizeApiError,
  setSession,
  setSharedRefreshPromise,
} from './api-client';

export {
  apiClient,
  ApiError,
  clearSession,
  getAccessToken,
  normalizeApiError,
  setSession,
};

const inflightGets = new Map<string, Promise<unknown>>();
const recentGetCache = new Map<string, { expiresAt: number; data: unknown; generation: number }>();
const GET_COALESCE_WINDOW_MS = 300;
const REQUEST_TIMEOUT_MS = 15000;

export function invalidateRequestCache(): void {
  inflightGets.clear();
  recentGetCache.clear();
}

async function send<T>(path: string, init: RequestInit = {}, authorized = false): Promise<T> {
  const token = getAccessToken();
  let response: Response;
  try {
    const timeoutSignal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    const signal = init.signal
      ? AbortSignal.any([init.signal, timeoutSignal])
      : timeoutSignal;
    response = await fetch(`/api/v1${path}`, {
      ...init,
      signal,
      credentials: 'same-origin',
      headers: {
        ...(init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        'X-Nexus-Request': '1',
        ...(authorized && token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new ApiError(504, 'REQUEST_TIMEOUT', 'Máy chủ phản hồi quá chậm. Vui lòng thử lại.');
    }
    throw new ApiError(0, 'NETWORK_ERROR', 'Không thể kết nối máy chủ. Vui lòng thử lại.');
  }
  if (response.status === 204) return undefined as T;
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const data = body as {
      code?: string;
      message?: string;
      traceId?: string;
      verificationChallenge?: Partial<VerificationChallenge>;
    } | null;
    const challenge = data?.verificationChallenge;
    const validChallenge =
      data?.code === 'EMAIL_NOT_VERIFIED' &&
      typeof challenge?.resendToken === 'string' &&
      challenge.resendToken.length <= 4096 &&
      typeof challenge.expiresAt === 'string' &&
      Number.isFinite(Date.parse(challenge.expiresAt))
        ? { resendToken: challenge.resendToken, expiresAt: challenge.expiresAt }
        : undefined;
    throw new ApiError(
      response.status,
      data?.code ?? 'SERVER_ERROR',
      data?.message ?? 'Dịch vụ tạm thời không khả dụng.',
      data?.traceId,
      validChallenge
    );
  }
  if (body === null) throw new ApiError(502, 'INVALID_RESPONSE', 'Máy chủ trả về dữ liệu không hợp lệ.');
  return body as T;
}

export function refreshSession(activityAt?: number): Promise<AuthSession> {
  const existing = getSharedRefreshPromise();
  if (existing) {
    return activityAt === undefined ? existing : existing.then(() => refreshSession(activityAt));
  }
  const current = getSessionGeneration();
  const run = async () => {
    if (activityAt !== undefined && (!getAccessToken() || sessionStorage.getItem('nexus:logged_out') === '1')) {
      throw new ApiError(401, 'SESSION_CHANGED', 'Phiên đăng nhập đã thay đổi.');
    }
    const body = activityAt === undefined ? {} : { activityAgeMs: Math.max(0, Date.now() - activityAt) };
    const session = await send<AuthSession>('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    if (current !== getSessionGeneration() || (activityAt !== undefined && sessionStorage.getItem('nexus:logged_out') === '1')) {
      throw new ApiError(401, 'SESSION_CHANGED', 'Phiên đăng nhập đã thay đổi.');
    }
    setSession(session);
    window.dispatchEvent(new CustomEvent<AuthSession>('nexus:session', { detail: session }));
    return session;
  };
  const promise = Promise.resolve(
    navigator.locks ? navigator.locks.request('nexus-auth-refresh', run) : run()
  )
    .catch(error => {
      if (error instanceof ApiError && error.status === 401 && error.code !== 'SESSION_CHANGED' && current === getSessionGeneration()) {
        clearSession();
      }
      throw error;
    })
    .finally(() => {
      setSharedRefreshPromise(null);
    });
  setSharedRefreshPromise(promise);
  return promise;
}

export async function request<T>(
  path: string,
  init: RequestInit = {},
  authorized = false
): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  const generation = getSessionGeneration();

  if (method !== 'GET' || init.cache === 'no-store') {
    recentGetCache.clear();
  } else {
    const cacheKey = `${authorized ? 'auth' : 'pub'}:${generation}:${path}`;
    const now = Date.now();
    const cached = recentGetCache.get(cacheKey);
    if (cached && cached.generation === generation && cached.expiresAt > now) {
      if (init.signal?.aborted) {
        throw new DOMException('The operation was aborted.', 'AbortError');
      }
      return cached.data as T;
    }

    const existing = inflightGets.get(cacheKey);
    if (existing) {
      const data = await (existing as Promise<T>);
      if (init.signal?.aborted) {
        throw new DOMException('The operation was aborted.', 'AbortError');
      }
      return data;
    }

    const { signal: _callerSignal, ...sharedInit } = init;
    const executeGet = (async (): Promise<T> => {
      try {
        const result = await send<T>(path, sharedInit, authorized);
        recentGetCache.set(cacheKey, {
          data: result,
          expiresAt: Date.now() + GET_COALESCE_WINDOW_MS,
          generation: getSessionGeneration(),
        });
        return result;
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401 || !authorized || path === '/auth/logout') {
          throw error;
        }
        await refreshSession();
        try {
          const retryResult = await send<T>(path, sharedInit, authorized);
          recentGetCache.set(cacheKey, {
            data: retryResult,
            expiresAt: Date.now() + GET_COALESCE_WINDOW_MS,
            generation: getSessionGeneration(),
          });
          return retryResult;
        } catch (retryError) {
          if (retryError instanceof ApiError && retryError.status === 401) clearSession();
          throw retryError;
        }
      } finally {
        inflightGets.delete(cacheKey);
      }
    })();

    inflightGets.set(cacheKey, executeGet);
    const data = await executeGet;
    if (init.signal?.aborted) {
      throw new DOMException('The operation was aborted.', 'AbortError');
    }
    return data;
  }

  try {
    return await send<T>(path, init, authorized);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401 || !authorized || path === '/auth/logout') {
      throw error;
    }
    await refreshSession();
    try {
      return await send<T>(path, init, authorized);
    } catch (retryError) {
      if (retryError instanceof ApiError && retryError.status === 401) clearSession();
      throw retryError;
    }
  }
}
