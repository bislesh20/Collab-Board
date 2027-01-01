# Step 9: Deploying to the Internet (Render + Neon)

## Goal
Get the app running somewhere other than your own machine, for free, so
anyone with the link can use it — without paying for AWS/GCP/Azure.

## The pieces, and where each one lives
| Piece             | Where it runs                          | Why this choice |
|--------------------|------------------------------------------|---------------------|
| React frontend      | **Render** — Static Site                 | Free, simple, serves the built `client/dist` files from a CDN. |
| Express + Socket.IO backend | **Render** — Web Service          | Free tier, supports long-running Node processes and WebSockets (needed for Socket.IO) — unlike purely serverless platforms. |
| PostgreSQL database | **Neon**                                 | Render removed its free Postgres tier; Neon's free tier is a real, separate Postgres instance with no card required. |
| Redis               | *Not deployed*                           | Nothing in the app actually uses Redis yet (see note below) — no point paying for or hosting something unused. |

### About Redis
The original plan mentioned Redis for caching/pub-sub. In practice, the
real-time feature (Step 6) didn't end up needing it — a single Socket.IO
server process handles broadcasting fine at this scale. Redis only
becomes necessary if the API is ever scaled to *multiple* server
instances (Socket.IO needs a shared pub-sub layer to broadcast across
instances then). Docker Compose still starts a local Redis container for
when that day comes, but nothing is deployed for it now — deploying unused
infrastructure would just be cost/complexity for no benefit.

## What changed in the code to make this deployable
Two settings only work correctly once frontend and backend live on two
different domains (e.g. `collab-board-client.onrender.com` and
`collab-board-api.onrender.com`) instead of `localhost`:

1. **The refresh-token cookie's `SameSite` attribute.** Browsers only send
   a cookie across different domains ("cross-site") if it's marked
   `SameSite=None`, and browsers only allow `SameSite=None` over HTTPS
   (`Secure`). Locally (`http://localhost`, same-site), `SameSite=Lax`
   works fine and doesn't require HTTPS. `server/src/utils/jwt.ts` now
   switches between the two based on `NODE_ENV`:
   ```ts
   const isProduction = process.env.NODE_ENV === "production";
   export const REFRESH_TOKEN_COOKIE_OPTIONS = {
     httpOnly: true,
     sameSite: isProduction ? "none" : "lax",
     secure: isProduction,
   };
   ```
   Every place that sets or clears the cookie (`routes/auth.ts`) now uses
   this one shared object, so the three places can't drift out of sync.

2. **`VITE_API_URL`.** The frontend already read this from
   `import.meta.env.VITE_API_URL` (Step 5) — it just needed an actual
   value pointing at the deployed backend instead of defaulting to
   `localhost:4000`. Vite bakes this into the built JS files at *build
   time*, which is why it has to be set before running `npm run build`,
   not as a runtime environment variable.

## `render.yaml` — the blueprint
Render can read a `render.yaml` file at the repo root and create both
services from it in one step ("Blueprint" deploy), instead of configuring
each one by hand. It defines:
- **`collab-board-api`**: a free Node web service. Its build command
  installs dependencies, compiles TypeScript (`npm run build:server`),
  and runs pending database migrations (`npm run db:migrate`) — so every
  deploy automatically brings the production database schema up to date,
  the same `drizzle-kit migrate` command used locally in Step 2.
- **`collab-board-client`**: a free static site. Its build command
  produces `client/dist`, which Render serves directly. The `routes`
  rewrite rule sends every path to `index.html` — necessary because React
  Router handles paths like `/boards/abc123` client-side; without the
  rewrite, reloading that URL would 404 at the server level before React
  ever runs.

A few values (`DATABASE_URL`, `CLIENT_URL`, `VITE_API_URL`) are marked
`sync: false` in the blueprint — Render won't invent values for secrets or
for URLs it doesn't know yet, so these get filled in by hand once, in the
dashboard, after the first deploy.

## Step-by-step: what you do in each dashboard

### 1. Database (Neon) — already done
Rather than clicking through Neon's website, this project was linked to an
existing Neon project straight from the terminal using the **Neon CLI**:
```bash
npm i -g neon@latest
neon login                 # opens a browser to sign in
neon init -y --agent claude-code --org-id <org-id> --project-id <project-id>
```
`neon init` writes two things at the repo root:
- **`neon.ts`** — committed to git. Declares which Neon services this
  project's policy provisions. CollabBoard only declares Postgres (no
  Object Storage, no Neon Realtime — this app has its own Socket.IO
  server from Step 6).
- **`.env.local`** — *not* committed (matches the `.env.*` gitignore
  rule) — holds the real `DATABASE_URL` for this Neon project, pulled
  down by the CLI. That's the value that goes into Render's
  `DATABASE_URL` environment variable in step 3 below; open
  `.env.local` locally to copy it rather than asking anyone to read it
  out in chat, since it's a real credential.

Migrations were already run against this database once, from `server/`,
to confirm the connection works end-to-end:
```bash
DATABASE_URL="<the connection string from .env.local>" npx drizzle-kit migrate
```

If you ever need to redo this for a *different* Neon project, the same
two commands (`neon login`, `neon init -y --agent <name> --org-id ...
--project-id ...`) are all that's required — no dashboard clicking.

### 2. Create the backend (Render Web Service)
1. Go to [render.com](https://render.com), sign up, and connect your
   GitHub account.
2. **New** → **Blueprint**, pick the `Collab-Board` repo. Render reads
   `render.yaml` and proposes both services — confirm.
3. Once `collab-board-api` exists, open its **Environment** tab and set:
   - `DATABASE_URL` → the connection string from `.env.local` (step 1).
   - `CLIENT_URL` → leave blank for now (comes back to this in step 4).
4. Trigger a manual deploy if it didn't start automatically. Watch the
   logs — the build step should show drizzle running migrations, then
   `Server listening on http://localhost:4000` (Render maps this to its
   own public HTTPS URL, e.g. `https://collab-board-api.onrender.com`).
5. Check `https://collab-board-api.onrender.com/api/health` in a browser
   — it should say `{"status":"ok","database":"connected"}`.

### 3. Create the frontend (Render Static Site)
This was already created by the same Blueprint step above. Open
`collab-board-client`'s **Environment** tab and set:
- `VITE_API_URL` → the backend's URL from step 2
  (`https://collab-board-api.onrender.com`).

Trigger a manual deploy (changing an env var on a static site requires a
rebuild to take effect, since it's baked in at build time).

### 4. Connect the two
Now that the frontend has a real URL (e.g.
`https://collab-board-client.onrender.com`), go back to
`collab-board-api`'s environment variables and set `CLIENT_URL` to that
address. Save — this redeploys the API with CORS now allowing requests
from the real frontend domain instead of only `localhost:5173`.

### 5. Try it
Open the frontend URL, register an account, create a board. If login
seems to "not stick" (you're logged out on refresh), double check:
- `CLIENT_URL` on the API matches the frontend's URL *exactly* (including
  `https://`, no trailing slash).
- `VITE_API_URL` on the client matches the API's URL the same way, and
  the client was **rebuilt** after setting it.

## A known limitation: Render's free tier sleeps
A free Render web service spins down after ~15 minutes with no traffic,
and the next request wakes it back up — which takes maybe 30–60 seconds.
This means the API (and therefore login, and Socket.IO reconnecting) will
feel slow after the app has been idle for a while. This is a cost
trade-off of the free tier, not a bug; Render's paid tier removes it.

## What's next
This was the last item from the original project plan. From here, natural
follow-ups (not required, just options) would be: a CI pipeline that runs
typechecking before deploy, a custom domain, or finally using that Redis
container for something once there's an actual second server instance to
justify it.
