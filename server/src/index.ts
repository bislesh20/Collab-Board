import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import "dotenv/config";
import { createServer } from "node:http";
import { sql } from "drizzle-orm";
import { db } from "./db/index.js";
import { authRouter } from "./routes/auth.js";
import { boardsRouter } from "./routes/boards.js";
import { columnsRouter } from "./routes/columns.js";
import { cardsRouter } from "./routes/cards.js";
import { initSocket } from "./realtime/socket.js";

const app = express();
const PORT = process.env.PORT ?? 4000;
const CLIENT_URL = process.env.CLIENT_URL ?? "http://localhost:5173";

// `credentials: true` + an explicit origin (not "*") is required for the
// browser to send/receive the httpOnly refresh-token cookie across origins
// (frontend on :5173, backend on :4000).
app.use(cors({ origin: CLIENT_URL, credentials: true }));
app.use(express.json());
app.use(cookieParser());

app.get("/api/health", async (_req, res) => {
  try {
    await db.execute(sql`select 1`);
    res.json({ status: "ok", database: "connected" });
  } catch (error) {
    res.status(503).json({ status: "error", database: "unreachable" });
  }
});

app.use("/api/auth", authRouter);
app.use("/api/boards", boardsRouter);
app.use("/api/columns", columnsRouter);
app.use("/api/cards", cardsRouter);

// Socket.IO needs the raw http.Server to attach to (it handles the
// WebSocket upgrade itself), so we create one explicitly and hand Express
// to it as the request listener, instead of calling app.listen() directly.
const httpServer = createServer(app);
initSocket(httpServer, CLIENT_URL);

httpServer.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
