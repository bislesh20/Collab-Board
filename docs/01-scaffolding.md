# Step 1: Project Scaffolding

## Goal
Set up the project skeleton: a monorepo containing a backend (`server`) and a
frontend (`client`), both in TypeScript, that can run side by side during
development.

## What "monorepo with workspaces" means
Instead of two totally separate projects with two sets of `node_modules`, we
use **npm workspaces**. The root `package.json` lists `server` and `client` as
workspaces. When you run `npm install` once at the root, npm installs the
dependencies for both projects and hoists shared ones into a single top-level
`node_modules` folder. This keeps installs fast and avoids duplicated
packages.

```
Collab_Board/
├── package.json        # root — defines the workspaces + shortcut scripts
├── docs/                # documentation for each build step (this folder)
├── server/              # Express + TypeScript backend
│   ├── package.json
│   ├── tsconfig.json
│   └── src/index.ts
└── client/              # React + TypeScript frontend (created by Vite)
    ├── package.json
    └── src/...
```

## Backend (`server/`)
- **Express** — minimal, unopinionated web framework for Node.js. We'll build
  the REST API on top of it.
- **TypeScript** — adds static types to JavaScript, catching mistakes before
  the code runs.
- **tsx** — lets us run TypeScript files directly in development (`tsx watch`
  restarts the server automatically when a file changes, similar to
  `nodemon`).
- **cors** — middleware that allows the frontend (running on a different port,
  `5173`) to call the backend (`4000`) without the browser blocking the
  request.
- **dotenv** — loads configuration values (like secrets and ports) from a
  `.env` file into `process.env`, so we don't hardcode them in source code.

`server/src/index.ts` right now does one thing: starts an Express server with
a single health-check route, `GET /api/health`, which returns
`{ "status": "ok" }`. This is the standard "is the server alive" endpoint
used for manual checks and automated monitoring later.

### Why `"type": "module"` and `NodeNext`?
The server's `package.json` sets `"type": "module"`, and `tsconfig.json` sets
`"module": "NodeNext"`. This makes the backend use modern ES Modules
(`import`/`export`) instead of the older CommonJS (`require`), matching how
the frontend already works and how most modern Node libraries are written.

## Frontend (`client/`)
Generated with `npm create vite@latest client -- --template react-ts`. Vite
is a fast build tool/dev server for frontend projects — it serves the React
app at `http://localhost:5173` with instant hot-reload while you edit code.
We did not modify the generated files yet; that happens once the backend has
something worth displaying.

## How to run it
From the project root:

```bash
npm install          # installs dependencies for both server and client
npm run dev:server   # starts the backend on http://localhost:4000
npm run dev:client   # starts the frontend on http://localhost:5173
```

(Run these in two separate terminals — each is a long-running process.)

## Verifying it works
- Visit `http://localhost:4000/api/health` → should return `{"status":"ok"}`.
- Visit `http://localhost:5173` → should show the default Vite + React
  starter page.

## What's next
Step 2 will set up PostgreSQL and Drizzle ORM so the backend has a real
database to store boards, columns, and cards.
