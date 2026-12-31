import { Server } from "socket.io";
import type { Server as HttpServer } from "node:http";
import { verifyAccessToken } from "../utils/jwt.js";
import { getBoardRole } from "../middleware/permissions.js";

let io: Server | null = null;

function roomName(boardId: string) {
  return `board:${boardId}`;
}

export function initSocket(httpServer: HttpServer, clientUrl: string): Server {
  io = new Server(httpServer, {
    cors: { origin: clientUrl, credentials: true },
  });

  // Every socket must present a valid access token (the same JWT used for
  // REST requests) before any event handler below runs. This mirrors
  // `requireAuth` in src/middleware/auth.ts, just for WebSocket connections
  // instead of HTTP requests.
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== "string") {
      return next(new Error("Missing auth token"));
    }
    try {
      const payload = verifyAccessToken(token);
      socket.data.userId = payload.userId;
      next();
    } catch {
      next(new Error("Invalid or expired access token"));
    }
  });

  io.on("connection", (socket) => {
    // A client joins a board's "room" to receive updates for it, and
    // leaves when it navigates away. Only members of the board are allowed
    // to join its room — same membership check the REST API uses.
    socket.on("board:join", async (boardId: string) => {
      const role = await getBoardRole(boardId, socket.data.userId);
      if (role) socket.join(roomName(boardId));
    });

    socket.on("board:leave", (boardId: string) => {
      socket.leave(roomName(boardId));
    });
  });

  return io;
}

// Called by REST route handlers after a board/column/card changes, to tell
// everyone else currently looking at that board to refresh. The socket
// that made the change is excluded — it already updated its own screen
// optimistically, so it doesn't need to be told again.
export function broadcastBoardChanged(boardId: string, excludeSocketId?: string) {
  if (!io) return;
  const target = excludeSocketId
    ? io.to(roomName(boardId)).except(excludeSocketId)
    : io.to(roomName(boardId));
  target.emit("board:changed");
}
