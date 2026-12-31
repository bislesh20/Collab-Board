# Step 2: Database — PostgreSQL + Drizzle ORM

## Goal
Give the backend a real, persistent database with a schema that models a
Kanban board, and a type-safe way to query it from TypeScript.

## Running Postgres and Redis locally with Docker Compose
Rather than installing PostgreSQL and Redis directly on the machine, we run
them as containers defined in `docker-compose.yml` at the project root:

```yaml
services:
  postgres: ...   # image: postgres:16-alpine, port 5432
  redis: ...       # image: redis:7-alpine,   port 6379
```

Each service gets a **named volume** (`postgres_data`, `redis_data`) so data
survives container restarts. Start them with:

```bash
docker compose up -d
```

This is purely a local development convenience — it does not affect how the
app is deployed later (Step: deployment will use managed hosted databases
instead, see "What's next" at the bottom).

## Why Drizzle ORM?
An ORM (Object-Relational Mapper) lets us describe database tables as
TypeScript code instead of hand-writing raw SQL everywhere. **Drizzle** was
chosen over alternatives like Prisma because:
- It generates plain SQL migration files you can read and review (no hidden
  magic).
- The schema file *is* the single source of truth, and TypeScript
  autocompletes queries based on it — if you rename a column, the compiler
  flags every place that breaks.
- `drizzle-kit` is a small CLI for generating and running migrations.

## The schema (`server/src/db/schema.ts`)
We modeled the Kanban domain as 7 tables:

| Table            | Purpose                                                                 |
|-------------------|--------------------------------------------------------------------------|
| `users`           | Registered accounts (email, hashed password, name).                    |
| `boards`          | A Kanban board, owned by a user.                                       |
| `board_members`   | Join table: which users can access a board, and their role (owner/editor/viewer). |
| `columns`         | The vertical lists on a board (e.g. "To Do", "In Progress", "Done").    |
| `cards`           | The draggable task cards that live inside a column.                     |
| `activity_logs`   | An audit trail — who did what, on which board, and when.                |
| `refresh_tokens`  | Hashed refresh tokens for the JWT auth flow (built in a later step).    |

### Key design decisions
- **UUID primary keys** (`uuid().defaultRandom()`) instead of auto-incrementing
  integers. UUIDs are safe to generate on the client or server, don't leak
  how many rows exist, and avoid collisions if we ever shard the database.
- **`position` as a plain integer** on both `columns` and `cards`. This is how
  drag-and-drop ordering is persisted — moving a card updates its `position`
  (and the positions of cards around it). It's simple to understand, which
  matters more at this stage than being the most efficient possible scheme.
- **`onDelete: "cascade"`** on foreign keys like `boardId` — if a board is
  deleted, its columns, cards, and memberships are deleted automatically by
  the database, so we don't have to remember to clean them up manually.
- **`board_members` is a separate table**, not a `role` column on `users`,
  because a single user can be a member of many boards with a *different*
  role on each one (owner of their own board, viewer on a teammate's).
- **A unique index on `(board_id, user_id)`** in `board_members` guarantees a
  user can't be added to the same board twice.

## Generating and running migrations
Drizzle's workflow is: edit `schema.ts` → generate a migration → apply it.

```bash
cd server
npx drizzle-kit generate   # reads schema.ts, writes SQL to drizzle/
npx drizzle-kit migrate    # runs any pending SQL files against DATABASE_URL
```

`drizzle.config.ts` tells the CLI where the schema lives, where to put
generated migrations, and which database to connect to (via `DATABASE_URL`
from `.env`). The first migration, `drizzle/0000_*.sql`, contains the
`CREATE TABLE` statements for all 7 tables — open it to see the raw SQL
Drizzle produced from our TypeScript schema.

## Connecting from the app (`server/src/db/index.ts`)
```ts
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
export const db = drizzle(pool, { schema });
```
A `Pool` manages a small set of reusable Postgres connections (opening a new
TCP connection per request would be slow). `drizzle()` wraps that pool and
gives us a typed query builder, e.g. `db.select().from(users)`.

## Environment variables
`server/.env` (not committed — see `.env.example` for the template) holds:
```
DATABASE_URL=postgres://collabboard:collabboard@localhost:5432/collabboard
REDIS_URL=redis://localhost:6379
```
These match the credentials defined in `docker-compose.yml`.

## Proving it works
`GET /api/health` now runs `select 1` against the database before responding:
```ts
app.get("/api/health", async (_req, res) => {
  try {
    await db.execute(sql`select 1`);
    res.json({ status: "ok", database: "connected" });
  } catch {
    res.status(503).json({ status: "error", database: "unreachable" });
  }
});
```
With Docker Compose running and migrations applied, this returns
`{"status":"ok","database":"connected"}`.

## What's next
Step 3 builds the JWT authentication flow (register/login/refresh) on top of
the `users` and `refresh_tokens` tables. Deployment (Render for the API,
a managed free-tier Postgres, Upstash for Redis) will come after the app
works end-to-end locally — we'll document that as its own step.
