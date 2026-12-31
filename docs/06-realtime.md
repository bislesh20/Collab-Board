# Step 6: Real-Time Updates with Socket.IO

## Goal
When one person changes a board (adds a card, moves one, invites someone),
everyone else currently looking at that board should see it happen — no
manual refresh.

## Why Socket.IO (and not polling, or raw WebSockets)
- **Polling** (re-fetch the board every few seconds) works, but either
  feels slow (long interval) or wastes requests (short interval).
- **Raw WebSockets** would require writing our own reconnect logic,
  message framing, and fallback for environments that block WebSockets.
- **Socket.IO** gives us rooms (grouping connections by board), automatic
  reconnection, and a fallback transport, with a small API — at the cost
  of being a bit more than a "pure" WebSocket.

## The core idea: "something changed, go re-fetch"
Rather than sending the full updated card/column data over the socket (and
having to keep two sources of truth — REST responses and socket payloads —
in sync), the server sends a tiny, generic signal:
```ts
io.to(`board:${boardId}`).emit("board:changed");
```
The client's only reaction to that event is to call the same `loadAll()`
function it already uses on page load — re-fetching the board, members,
and activity log over the existing REST API. This is simpler to reason
about (one source of truth: the REST API) at the cost of being less
bandwidth-efficient than sending a granular diff — a reasonable trade for
a board with a handful of columns and cards.

## Server: authenticating a socket connection (`src/realtime/socket.ts`)
A WebSocket connection doesn't have `Authorization` headers like a normal
HTTP request, but Socket.IO lets the client send custom data when
connecting (`socket.handshake.auth`). We reuse the exact same access token
and verification function from Step 3:
```ts
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  try {
    socket.data.userId = verifyAccessToken(token).userId;
    next();
  } catch {
    next(new Error("Invalid or expired access token"));
  }
});
```
This runs once per connection, before any event handler — the same job
`requireAuth` middleware does for REST routes.

## Rooms: only board members hear about that board
After connecting, a client explicitly asks to join a board:
```ts
socket.on("board:join", async (boardId) => {
  const role = await getBoardRole(boardId, socket.data.userId);
  if (role) socket.join(`board:${boardId}`);
});
```
This reuses `getBoardRole()` from Step 4's permission system — the same
membership check the REST API uses. A socket that isn't a member of a
board is simply never added to its room, so it never receives that board's
events. `socket.on("board:leave", ...)` removes it again when the user
navigates away.

## Not notifying yourself
If I move a card, my own browser already updated its screen optimistically
(Step 5). Being told "something changed" again and re-fetching would be
pointless — but *other* people viewing the board do need to hear about it.
Each API request from the client carries a small `X-Socket-Id` header
identifying which of its own live connections made the change:
```ts
// client: every apiFetch() call attaches this automatically
headers.set("X-Socket-Id", socketId);

// server: utils/notifyBoardChanged.ts
const socketId = req.header("x-socket-id");
io.to(room).except(socketId).emit("board:changed");
```
`.except(socketId)` is Socket.IO's way of broadcasting to a room while
skipping one specific connection.

## Where the broadcast is triggered
One line, `notifyBoardChanged(req, boardId)`, was added at the end of every
mutating route handler: renaming a board, adding/removing/changing a
member's role, creating/renaming/deleting a column, and
creating/moving/updating/deleting a card. It sits right next to the
`logActivity(...)` call from Step 4 — both are "a thing happened, tell the
relevant systems about it" side effects.

## Client: one shared connection, joined to whatever board is open
`src/realtime.ts` keeps a single Socket.IO connection for the whole app
session (not one per board):
```ts
export function connectSocket(): Socket {
  if (socket) return socket;
  socket = io(API_URL, { auth: { token: getAccessToken() } });
  socket.on("connect", () => setSocketId(socket!.id ?? null));
  return socket;
}
```
`BoardPage.tsx` connects (or reuses the existing connection) and joins that
board's room on mount, and leaves the room on unmount:
```tsx
useEffect(() => {
  const socket = connectSocket();
  socket.emit("board:join", boardId);
  socket.on("board:changed", loadAll);
  return () => {
    socket.emit("board:leave", boardId);
    socket.off("board:changed", loadAll);
  };
}, [boardId]);
```
`AuthContext`'s `logout()` disconnects the socket entirely — there's no
reason to stay connected once there's no user.

## A known simplification
The socket authenticates once, at connection time, using whatever access
token is current then. If a user keeps a board open for longer than the
15-minute access-token lifetime without making any REST request (which
would normally trigger a silent refresh), the *socket* itself doesn't
re-authenticate — only new REST calls do. In practice the socket connection
just keeps working (Socket.IO doesn't recheck the token after the initial
handshake), so this isn't something a user would notice, but it means the
socket's identity isn't re-verified on a schedule the way REST requests
are. Revisiting this (e.g. re-authenticating the socket after every REST
token refresh) would be a reasonable next hardening step, not needed for
the current scope.

## Manually verified
Using two separate browser contexts (simulating two different people):
1. User A registered, created a board, and invited User B as an editor.
2. User B registered and opened the same board (shared link).
3. User A added a column ("Backlog") and a card ("Realtime card") —
   **without User B refreshing anything**.
4. User B's screen showed both the new column and the new card appear
   automatically, and the activity sidebar updated too.
5. No console/page errors on either side.

## What's next
With the full feature set from the original plan working locally
(real-time board, drag-and-drop, roles, auth, activity log), the remaining
piece is deployment: the API to Render, Postgres to a managed free tier
(e.g. Neon), and Redis to Upstash if/when it's actually needed (Redis
hasn't been used yet in the app itself — only started via Docker Compose
for Step 2 — so a later step will decide what, if anything, to use it for
before deciding it's worth deploying).
