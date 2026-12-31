export const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:4000";

// The access token lives only in memory (a module-level variable), never
// in localStorage — that avoids exposing it to any XSS that runs on the
// page. It's lost on a full page reload, which is why `AuthContext` calls
// `/api/auth/refresh` (using the httpOnly cookie) once on startup to get a
// new one silently.
let accessToken: string | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

// Set once the Socket.IO connection is established (see realtime.ts). Sent
// on every API request so the server knows which live connection to skip
// when it broadcasts "something changed" to everyone viewing the same
// board — the tab that made the change already updated its own screen.
let socketId: string | null = null;

export function setSocketId(id: string | null) {
  socketId = id;
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function refreshAccessToken(): Promise<string | null> {
  const res = await fetch(`${API_URL}/api/auth/refresh`, {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) return null;
  const data = await res.json();
  accessToken = data.accessToken;
  return accessToken;
}

// A thin wrapper around fetch() that:
// 1. Sends the in-memory access token as a Bearer header.
// 2. Sends cookies (`credentials: "include"`) so the refresh-token cookie works.
// 3. On a 401 (expired access token), tries exactly once to refresh and
//    replay the original request before giving up.
export async function apiFetch(path: string, options: RequestInit = {}, isRetry = false): Promise<Response> {
  const headers = new Headers(options.headers);
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  if (socketId) headers.set("X-Socket-Id", socketId);
  if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");

  const res = await fetch(`${API_URL}${path}`, { ...options, headers, credentials: "include" });

  if (res.status === 401 && !isRetry) {
    const newToken = await refreshAccessToken();
    if (newToken) return apiFetch(path, options, true);
  }

  return res;
}

// Parses the JSON body and throws ApiError for non-2xx responses, so
// calling code can just `await apiJson(...)` and catch one error type.
export async function apiJson<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await apiFetch(path, options);
  if (res.status === 204) return undefined as T;

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(data?.error ?? `Request failed with status ${res.status}`, res.status);
  }
  return data as T;
}
