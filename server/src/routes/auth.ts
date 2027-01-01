import { Router } from "express";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { users, refreshTokens } from "../db/schema.js";
import { hashPassword, comparePassword } from "../utils/password.js";
import {
  signAccessToken,
  generateRefreshToken,
  hashRefreshToken,
  REFRESH_TOKEN_COOKIE,
  REFRESH_TOKEN_TTL_MS_EXPORT,
  REFRESH_TOKEN_COOKIE_OPTIONS,
} from "../utils/jwt.js";
import { requireAuth } from "../middleware/auth.js";

export const authRouter = Router();

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, "Password must be at least 8 characters"),
  name: z.string().min(1).max(100),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

// Issues a fresh access token + refresh token pair for a user, storing the
// refresh token's hash in the database and setting it as an httpOnly cookie.
async function issueTokens(res: import("express").Response, user: { id: string; email: string }) {
  const accessToken = signAccessToken({ userId: user.id, email: user.email });
  const { token: refreshToken, expiresAt } = generateRefreshToken();

  await db.insert(refreshTokens).values({
    userId: user.id,
    tokenHash: hashRefreshToken(refreshToken),
    expiresAt,
  });

  res.cookie(REFRESH_TOKEN_COOKIE, refreshToken, {
    ...REFRESH_TOKEN_COOKIE_OPTIONS,
    maxAge: REFRESH_TOKEN_TTL_MS_EXPORT,
  });

  return accessToken;
}

authRouter.post("/register", async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const { email, password, name } = parsed.data;

  const existing = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (existing) {
    return res.status(409).json({ error: "An account with this email already exists" });
  }

  const passwordHash = await hashPassword(password);
  const [user] = await db.insert(users).values({ email, name, passwordHash }).returning();

  const accessToken = await issueTokens(res, user);
  res.status(201).json({
    accessToken,
    user: { id: user.id, email: user.email, name: user.name },
  });
});

authRouter.post("/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const { email, password } = parsed.data;

  const user = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (!user) {
    return res.status(401).json({ error: "Invalid email or password" });
  }

  const valid = await comparePassword(password, user.passwordHash);
  if (!valid) {
    return res.status(401).json({ error: "Invalid email or password" });
  }

  const accessToken = await issueTokens(res, user);
  res.json({
    accessToken,
    user: { id: user.id, email: user.email, name: user.name },
  });
});

authRouter.post("/refresh", async (req, res) => {
  const token = req.cookies?.[REFRESH_TOKEN_COOKIE];
  if (!token) {
    return res.status(401).json({ error: "No refresh token provided" });
  }

  const tokenHash = hashRefreshToken(token);
  const stored = await db.query.refreshTokens.findFirst({
    where: eq(refreshTokens.tokenHash, tokenHash),
  });

  if (!stored || stored.expiresAt < new Date()) {
    res.clearCookie(REFRESH_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE_OPTIONS);
    return res.status(401).json({ error: "Refresh token is invalid or expired" });
  }

  const user = await db.query.users.findFirst({ where: eq(users.id, stored.userId) });
  if (!user) {
    return res.status(401).json({ error: "User no longer exists" });
  }

  // Rotate: delete the used refresh token and issue a brand new one. This
  // limits how long a stolen refresh token stays useful.
  await db.delete(refreshTokens).where(eq(refreshTokens.id, stored.id));
  const accessToken = await issueTokens(res, user);

  res.json({ accessToken });
});

authRouter.post("/logout", async (req, res) => {
  const token = req.cookies?.[REFRESH_TOKEN_COOKIE];
  if (token) {
    await db.delete(refreshTokens).where(eq(refreshTokens.tokenHash, hashRefreshToken(token)));
  }
  res.clearCookie(REFRESH_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE_OPTIONS);
  res.status(204).send();
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const user = await db.query.users.findFirst({ where: eq(users.id, req.user!.userId) });
  if (!user) {
    return res.status(404).json({ error: "User not found" });
  }
  res.json({ id: user.id, email: user.email, name: user.name });
});
