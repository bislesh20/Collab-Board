import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import { API_URL, getAccessToken, setSocketId } from "./api/client";

let socket: Socket | null = null;

// Reuses a single connection for the whole app session instead of opening
// a new one per board — switching boards just means leaving one room
// ("board:join"/"board:leave") and joining another on the same socket.
export function connectSocket(): Socket {
  if (socket) return socket;

  socket = io(API_URL, { auth: { token: getAccessToken() } });
  socket.on("connect", () => setSocketId(socket!.id ?? null));
  socket.on("disconnect", () => setSocketId(null));
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
  setSocketId(null);
}
