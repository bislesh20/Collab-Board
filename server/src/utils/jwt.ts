import jwt from "jsonwebtoken";
import crypto from "node:crypto";

const ACCESS_TOKEN_SECRET = process.env.JWT_ACCESS_SECRET!;

const ACCESS_TOKEN_TTL = "15m";
const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export type AccessTokenPayload = {
  userId: string;
  email: string;
};

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, ACCESS_TOKEN_SECRET, { expiresIn: ACCESS_TOKEN_TTL });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  return jwt.verify(token, ACCESS_TOKEN_SECRET) as AccessTokenPayload;
}

// Refresh tokens are random strings, not JWTs — they carry no data of their
// own. The server looks them up in the `refresh_tokens` table to find the
// user they belong to. This lets us revoke a single refresh token (e.g. on
// logout) without having to track a blocklist of JWTs.
export function generateRefreshToken(): { token: string; expiresAt: Date } {
  const token = crypto.randomBytes(48).toString("hex");
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);
  return { token, expiresAt };
}

// We never store the raw refresh token in the database — only a SHA-256
// hash of it. If the database were ever leaked, the tokens inside it would
// be useless to an attacker (same reasoning as hashing passwords).
export function hashRefreshToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export const REFRESH_TOKEN_COOKIE = "refreshToken";
export const REFRESH_TOKEN_TTL_MS_EXPORT = REFRESH_TOKEN_TTL_MS;

// In development the API and client are on the same site (both
// localhost), so `sameSite: "lax"` is enough and works over plain HTTP.
// In production they're on two different domains (e.g. the API on
// Render, the client on Vercel/Render static hosting), which is
// "cross-site" as far as the browser is concerned — that requires
// `sameSite: "none"`, which in turn only works when `secure: true`
// (HTTPS), since browsers refuse to send a SameSite=None cookie over
// plain HTTP.
const isProduction = process.env.NODE_ENV === "production";

export const REFRESH_TOKEN_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: isProduction ? ("none" as const) : ("lax" as const),
  secure: isProduction,
};
