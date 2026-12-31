# CollabBoard

A real-time collaborative Kanban/project tracker, built step by step as a
learning project.

**Stack:** React + TypeScript (client), Express + TypeScript (server),
PostgreSQL + Drizzle ORM, Socket.IO, Redis, JWT auth.

## Project layout
- `server/` — Express API backend
- `client/` — React frontend
- `docs/` — a written explanation of every build step, in order. Start at
  [`docs/01-scaffolding.md`](docs/01-scaffolding.md).

## Running locally
```bash
npm install
npm run dev:server   # http://localhost:4000
npm run dev:client   # http://localhost:5173
```
