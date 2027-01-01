import { defineConfig } from "@neon/config/v1";

// Declares which Neon services this project's policy provisions. CollabBoard
// only uses Postgres (via DATABASE_URL in server/.env) — no Neon Object
// Storage (we don't upload files) and no Neon Realtime (the app has its own
// Socket.IO server for live updates, see docs/06-realtime.md).
export default defineConfig({});
