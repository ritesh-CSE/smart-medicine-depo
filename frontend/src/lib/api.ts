import axios, { AxiosError } from 'axios';
import type { ApiErrorBody, ApiSuccess, Paged, PaginationMeta } from '../types/api';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000/api';

/**
 * The JWT is kept in localStorage so a session survives a page reload. Only the
 * token is stored client-side; all application data lives in the backend DB.
 * The backend re-checks the account on every request, so deactivation is immediate.
 */
const TOKEN_KEY = 'sml_access_token';

export const tokenStorage = {
  get: (): string | null => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

apiClient.interceptors.request.use((config) => {
  const token = tokenStorage.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let unauthorizedHandler: (() => void) | null = null;
/** Registered by AuthProvider: called when an authenticated request gets 401. */
export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    const isAuthAttempt = error.config?.url?.startsWith('/auth/login') || error.config?.url?.startsWith('/auth/register');
    if (error.response?.status === 401 && tokenStorage.get() && !isAuthAttempt) unauthorizedHandler?.();
    return Promise.reject(error);
  },
);

/** Error thrown by the API helpers, carrying the backend's error code. */
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number | null,
    public readonly code: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Field-level messages from a VALIDATION_ERROR response, keyed by field path. */
  get fieldErrors(): Record<string, string> {
    if (!Array.isArray(this.details)) return {};
    const result: Record<string, string> = {};
    for (const item of this.details as { path?: string; message?: string }[]) {
      if (item.path && item.message && !result[item.path]) result[item.path] = item.message;
    }
    return result;
  }
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof AxiosError) {
    const body = error.response?.data as ApiErrorBody | undefined;
    if (body?.error) {
      return new ApiError(body.error.message, error.response?.status ?? null, body.error.code, body.error.details);
    }
    if (!error.response) {
      return new ApiError('Cannot reach the server. Check that the API is running and try again.', null, 'NETWORK_ERROR');
    }
    return new ApiError(error.message, error.response.status, 'HTTP_ERROR');
  }
  return new ApiError('Unexpected error', null, 'UNKNOWN');
}

async function unwrap<T>(promise: Promise<{ data: ApiSuccess<T> }>): Promise<ApiSuccess<T>> {
  try {
    return (await promise).data;
  } catch (error) {
    throw toApiError(error);
  }
}

export async function apiGet<T>(url: string, params?: object): Promise<T> {
  return (await unwrap<T>(apiClient.get(url, { params }))).data;
}

export async function apiGetPaged<T, M = PaginationMeta>(url: string, params?: object): Promise<Paged<T, M>> {
  const body = await unwrap<T[]>(apiClient.get(url, { params }));
  return { items: body.data, meta: body.meta as M };
}

export async function apiPost<T>(url: string, payload?: unknown): Promise<T> {
  return (await unwrap<T>(apiClient.post(url, payload))).data;
}

export async function apiPut<T>(url: string, payload?: unknown): Promise<T> {
  return (await unwrap<T>(apiClient.put(url, payload))).data;
}

export async function apiPatch<T>(url: string, payload?: unknown): Promise<T> {
  return (await unwrap<T>(apiClient.patch(url, payload))).data;
}

export async function apiDelete<T>(url: string): Promise<T> {
  return (await unwrap<T>(apiClient.delete(url))).data;
}
