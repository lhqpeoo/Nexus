import axios, {
  AxiosError,
  type AxiosInstance,
  type AxiosRequestConfig,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from "axios";
import type { AuthSession, VerificationChallenge } from "../types/auth";

// ============================================================================
// 1. STANDARDIZED BACKEND ENVELOPE & ERROR TYPES (AGENT_BACKEND.md Section 6.1)
// ============================================================================

export interface FieldValidationError {
  field: string;
  message: string;
}

export interface BackendErrorPayload {
  statusCode?: number;
  code?: string;
  message?: string;
  traceId?: string;
  errors?: FieldValidationError[];
  verificationChallenge?: Partial<VerificationChallenge>;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public traceId?: string,
    public verificationChallenge?: VerificationChallenge,
    public errors?: FieldValidationError[],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
  skipAuthRefresh?: boolean;
}

// ============================================================================
// 2. IN-MEMORY TOKEN & SINGLE-FLIGHT REFRESH STATE
// ============================================================================

let accessToken: string | null = null;
let refreshPromise: Promise<AuthSession> | null = null;
let sessionGeneration = 0;

export function getAccessToken(): string | null {
  return accessToken;
}

export function getSessionGeneration(): number {
  return sessionGeneration;
}

export function getSharedRefreshPromise(): Promise<AuthSession> | null {
  return refreshPromise;
}

export function setSharedRefreshPromise(promise: Promise<AuthSession> | null): void {
  refreshPromise = promise;
}

export function setSession(session: AuthSession | null): void {
  sessionGeneration += 1;
  accessToken = session?.accessToken ?? null;
}

export function clearSession(): void {
  setSession(null);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("nexus:expired"));
  }
}

// ============================================================================
// 3. ERROR NORMALIZER (F12 Shield & Standardized Message Extraction)
// ============================================================================

export function normalizeApiError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  if (axios.isAxiosError(error)) {
    const axiosErr = error as AxiosError<BackendErrorPayload>;

    if (axiosErr.code === "ERR_CANCELED") {
      throw error;
    }

    if (!axiosErr.response) {
      return new ApiError(
        0,
        "NETWORK_ERROR",
        "Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.",
      );
    }

    const status = axiosErr.response.status;
    const data = axiosErr.response.data;
    const challenge = data?.verificationChallenge;
    const validChallenge =
      data?.code === "EMAIL_NOT_VERIFIED" &&
      typeof challenge?.resendToken === "string" &&
      challenge.resendToken.length <= 4096 &&
      typeof challenge.expiresAt === "string" &&
      Number.isFinite(Date.parse(challenge.expiresAt))
        ? { resendToken: challenge.resendToken, expiresAt: challenge.expiresAt }
        : undefined;

    const firstFieldError = data?.errors?.[0]?.message;
    const message =
      data?.message ||
      firstFieldError ||
      "Dịch vụ tạm thời không khả dụng. Vui lòng thử lại.";

    return new ApiError(
      status,
      data?.code ?? `HTTP_${status}`,
      message,
      data?.traceId,
      validChallenge,
      data?.errors,
    );
  }

  if (error instanceof DOMException && error.name === "AbortError") {
    throw error;
  }

  return new ApiError(
    500,
    "UNKNOWN_ERROR",
    error instanceof Error ? error.message : "Đã xảy ra lỗi không xác định.",
  );
}

// ============================================================================
// 4. AXIOS INSTANCE & INTERCEPTORS (baseURL = '/api/v1')
// ============================================================================

export const apiClient: AxiosInstance = axios.create({
  baseURL: "/api/v1",
  timeout: 15000,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
    "X-Nexus-Request": "1",
  },
});

/**
 * Request Interceptor:
 * Automatically injects `Authorization: Bearer <accessToken>` if available.
 */
apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    if (accessToken && !config.headers.has("Authorization")) {
      config.headers.set("Authorization", `Bearer ${accessToken}`);
    }
    config.headers.set("X-Nexus-Request", "1");
    return config;
  },
  (error: unknown) => Promise.reject(normalizeApiError(error)),
);

/**
 * Single-flight Refresh Token Rotation (`/api/v1/auth/refresh`)
 * Prevents multiple concurrent 401 responses from triggering duplicate refresh calls.
 */
export function refreshSession(): Promise<AuthSession> {
  if (refreshPromise) {
    return refreshPromise;
  }

  const currentGeneration = sessionGeneration;

  const executeRefresh = async (): Promise<AuthSession> => {
    const response = await apiClient.post<AuthSession>("/auth/refresh", {}, {
      skipAuthRefresh: true,
    } as AxiosRequestConfig);
    const session = response.data;

    if (currentGeneration !== sessionGeneration) {
      throw new ApiError(
        401,
        "SESSION_CHANGED",
        "Phiên đăng nhập đã thay đổi.",
      );
    }

    setSession(session);
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent<AuthSession>("nexus:session", { detail: session }),
      );
    }
    return session;
  };

  const lockRunner =
    typeof navigator !== "undefined" && navigator.locks
      ? navigator.locks.request("nexus-auth-refresh", executeRefresh)
      : executeRefresh();

  refreshPromise = Promise.resolve(lockRunner)
    .catch((error: unknown) => {
      const normalized = normalizeApiError(error);
      if (
        normalized.status === 401 &&
        currentGeneration === sessionGeneration
      ) {
        clearSession();
      }
      throw normalized;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
}

/**
 * Response Interceptor:
 * - On 401 Unauthorized: Automatically refreshes JWT token once and replays the failed request.
 * - On any other error: Normalizes into a clean `ApiError` with standardized message & traceId.
 */
apiClient.interceptors.response.use(
  (response: AxiosResponse) => response,
  async (error: AxiosError<BackendErrorPayload>) => {
    const originalConfig = error.config as RetryableRequestConfig | undefined;
    const status = error.response?.status;
    const requestUrl = originalConfig?.url ?? "";

    const isAuthEndpoint =
      requestUrl.includes("/auth/login") ||
      requestUrl.includes("/auth/refresh") ||
      requestUrl.includes("/auth/logout");

    if (
      status === 401 &&
      originalConfig &&
      !originalConfig._retry &&
      !originalConfig.skipAuthRefresh &&
      !isAuthEndpoint
    ) {
      originalConfig._retry = true;
      try {
        const newSession = await refreshSession();
        originalConfig.headers.set(
          "Authorization",
          `Bearer ${newSession.accessToken}`,
        );
        return await apiClient.request(originalConfig);
      } catch (refreshErr) {
        clearSession();
        return Promise.reject(normalizeApiError(refreshErr));
      }
    }

    return Promise.reject(normalizeApiError(error));
  },
);
