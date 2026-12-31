import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { User } from "../types";
import { apiFetch, setAccessToken } from "../api/client";
import * as authApi from "../api/auth";
import { disconnectSocket } from "../realtime";

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, name: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  // Starts true: on first load we don't yet know if the refresh-token
  // cookie from a previous session is still valid.
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Silently try to turn the httpOnly refresh cookie (if any) into a
    // fresh access token, so refreshing the page doesn't log the user out.
    async function restoreSession() {
      const res = await apiFetch("/api/auth/refresh", { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        setAccessToken(data.accessToken);
        const me = await authApi.fetchCurrentUser();
        setUser(me);
      }
      setLoading(false);
    }
    restoreSession();
  }, []);

  async function login(email: string, password: string) {
    const loggedInUser = await authApi.login(email, password);
    setUser(loggedInUser);
  }

  async function register(email: string, password: string, name: string) {
    const newUser = await authApi.register(email, password, name);
    setUser(newUser);
  }

  async function logout() {
    await authApi.logout();
    disconnectSocket();
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>{children}</AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
