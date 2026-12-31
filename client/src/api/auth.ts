import { apiJson, apiFetch, setAccessToken } from "./client";
import type { User } from "../types";

type AuthResponse = { accessToken: string; user: User };

export async function register(email: string, password: string, name: string): Promise<User> {
  const data = await apiJson<AuthResponse>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ email, password, name }),
  });
  setAccessToken(data.accessToken);
  return data.user;
}

export async function login(email: string, password: string): Promise<User> {
  const data = await apiJson<AuthResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  setAccessToken(data.accessToken);
  return data.user;
}

export async function logout(): Promise<void> {
  await apiFetch("/api/auth/logout", { method: "POST" });
  setAccessToken(null);
}

export async function fetchCurrentUser(): Promise<User> {
  return apiJson<User>("/api/auth/me");
}
