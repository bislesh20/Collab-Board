import type { Request } from "express";
import { broadcastBoardChanged } from "../realtime/socket.js";

// The client sends its own socket id in this header on every API request
// (see client/src/api/client.ts). That's how the server knows which
// connected socket to skip when broadcasting — the browser tab that made
// the change already updated itself, so it doesn't need the notification.
export function notifyBoardChanged(req: Request, boardId: string) {
  const socketId = req.header("x-socket-id");
  broadcastBoardChanged(boardId, socketId ?? undefined);
}
