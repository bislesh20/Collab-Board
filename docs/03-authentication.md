# Step 3: Authentication — JWT Access + Refresh Tokens

## Goal
Let users register and log in, and keep them logged in securely without
asking them to re-enter credentials every few minutes.

## The two-token pattern
We use **two different tokens** instead of one, because they solve two
different problems:

| Token            | Lifetime | Where it's stored                 | Purpose                                      |
|-------------------|----------|-------------------------------------|-----------------------------------------------|
| **Access token**  | 15 minutes | In memory on the client (not persisted) | Sent with every API request to prove who you are |
| **Refresh token** | 7 days     | `httpOnly` cookie, hash stored in DB | Used only to get a new access token when the old one expires |

**Why not just one long-lived token?** If an access token is ever stolen
(e.g. leaked in a log, intercepted), the shorter its lifetime, the smaller
the damage window. But if *every* token only lasted 15 minutes, users would
need to log in again constantly. The refresh token solves that: it's
long-lived but far more protected (`httpOnly` cookie — JavaScript running on
the page can't read it, which blocks most XSS token-theft attacks), and it's
checked against the database, so a specific refresh token can be revoked
(e.g. on logout) at any time.

## Password hashing (`src/utils/password.ts`)
Passwords are never stored in plain text. `bcryptjs` hashes the password
with a random "salt" baked in, using 10 rounds of a deliberately slow
algorithm. "Slow" is a feature here — it makes brute-forcing a leaked
password hash impractical. `bcrypt.compare()` re-hashes the submitted
password with the same salt and compares the results, without ever needing
to "decrypt" the stored hash (hashing is one-way).

## Tokens (`src/utils/jwt.ts`)
- **Access tokens are JWTs** (JSON Web Tokens): a signed blob containing
  `{ userId, email }`. Anyone can *read* a JWT's contents (it's just
  base64), but only the server — which holds `JWT_ACCESS_SECRET` — can
  produce a validly *signed* one. `jwt.verify()` checks that signature and
  rejects anything tampered with or expired.
- **Refresh tokens are NOT JWTs** — they're random 96-character hex strings
  with no embedded data. The server looks them up in the `refresh_tokens`
  table to find out which user they belong to. This is what makes
  revocation possible: deleting the matching database row instantly
  invalidates that token, which you can't do with a stateless JWT.
- Before storing a refresh token, we hash it with SHA-256
  (`hashRefreshToken`) — same reasoning as password hashing: if the
  database leaks, the stored hashes can't be replayed as valid tokens.

## Middleware (`src/middleware/auth.ts`)
`requireAuth` reads the `Authorization: Bearer <token>` header, verifies the
JWT, and attaches the decoded payload to `req.user`. Any route that needs a
logged-in user (like `GET /api/auth/me`, and later all the board routes)
adds this as a second argument: `router.get("/me", requireAuth, handler)`.

## Routes (`src/routes/auth.ts`)
| Route                  | What it does                                                        |
|--------------------------|------------------------------------------------------------------------|
| `POST /api/auth/register` | Validates input with `zod`, checks the email isn't taken, hashes the password, creates the user, and logs them in immediately. |
| `POST /api/auth/login`    | Looks up the user by email, compares the password hash, logs them in. |
| `POST /api/auth/refresh`  | Reads the refresh-token cookie, validates it against the database, **rotates** it (deletes the old one, issues a new access + refresh token pair), and returns a fresh access token. |
| `POST /api/auth/logout`   | Deletes the matching refresh token from the database and clears the cookie. |
| `GET /api/auth/me`        | Protected by `requireAuth`; returns the current user's profile. |

### Why rotate the refresh token on every refresh?
Each time `/refresh` is called, the old refresh token is deleted and a new
one is issued. If a stolen refresh token is ever used by an attacker before
the real user uses theirs, the real user's next refresh attempt will fail
(their token was already replaced) — giving us a signal that something is
wrong, and limiting how long a stolen token stays valid.

## `zod` for input validation
Instead of manually checking `if (!req.body.email) ...`, we describe the
expected shape once:
```ts
const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1).max(100),
});
```
`schema.safeParse(req.body)` returns either the validated, typed data or a
list of readable error messages — no manual type-checking needed.

## CORS and cookies across ports
In development, the frontend runs on `http://localhost:5173` and the
backend on `http://localhost:4000` — different origins as far as the
browser is concerned. For the browser to send/receive the `httpOnly`
refresh-token cookie across that boundary, the server's CORS config must
set a specific origin (not `"*"`) and `credentials: true`:
```ts
app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
```

## Manually verified
With the server running, this sequence was tested end-to-end:
1. `POST /register` → 201, returns access token + user, sets refresh cookie.
2. `POST /register` again with the same email → 409 "already exists".
3. `POST /login` with the wrong password → 401 "Invalid email or password".
4. `GET /me` with the access token → 200, returns the user's profile.
5. `GET /me` with no `Authorization` header → 401.
6. `POST /refresh` using the cookie → 200, returns a new access token.
7. `POST /logout` → 204, refresh token deleted from the database.

## What's next
Step 4 builds the board/column/card REST API (the actual Kanban data),
protected by `requireAuth` and the `board_members` role system.
