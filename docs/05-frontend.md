# Step 5: React Frontend — Auth, Boards, and Drag-and-Drop

## Goal
Build the UI on top of the Steps 1–4 API: register/login, a list of your
boards, and a board view where you can add columns/cards and drag cards
between columns.

## New libraries
- **`react-router-dom`** — client-side routing. Lets `/login`, `/boards`,
  and `/boards/:boardId` render different pages without a full page reload.
- **`@dnd-kit/core` + `@dnd-kit/sortable`** — drag-and-drop. Chosen over
  rolling our own with raw HTML5 drag events because dnd-kit handles touch
  devices, keyboard accessibility, and the fiddly pointer math out of the
  box.

## File layout
```
client/src/
├── api/
│   ├── client.ts     # fetch wrapper: auth header, cookie, auto-refresh-on-401
│   ├── auth.ts        # register/login/logout/me calls
│   └── boards.ts      # every board/column/card/member/activity call
├── context/
│   └── AuthContext.tsx  # who's logged in, exposed via useAuth()
├── permissions.ts     # client-side mirror of the server's role check
├── components/
│   ├── ProtectedRoute.tsx
│   ├── BoardColumn.tsx
│   └── CardItem.tsx
├── pages/
│   ├── LoginPage.tsx
│   ├── RegisterPage.tsx
│   ├── BoardsListPage.tsx
│   └── BoardPage.tsx   # the drag-and-drop board view
└── App.tsx             # routes
```

## Where the access token lives, and why
`api/client.ts` keeps the access token in a **module-level variable**, not
`localStorage`:
```ts
let accessToken: string | null = null;
export function setAccessToken(token: string | null) { accessToken = token; }
```
`localStorage` is readable by any JavaScript running on the page — including
an attacker's script if the app ever had an XSS bug. Keeping the token only
in memory means a full page reload wipes it, which is why on startup
`AuthContext` silently calls `POST /api/auth/refresh` (sending the
`httpOnly` refresh cookie from Step 3) to get a new access token without
asking the user to log in again.

## Auto-refresh on 401
`apiFetch()` wraps every request:
```ts
const res = await fetch(url, { ...options, headers, credentials: "include" });
if (res.status === 401 && !isRetry) {
  const newToken = await refreshAccessToken();
  if (newToken) return apiFetch(path, options, true);
}
```
If an access token has expired (15 minutes, from Step 3), the very next API
call transparently refreshes it and retries — once. If the refresh itself
fails (the refresh token is also expired, or was revoked), the error
propagates normally and the user is sent back to `/login` by `ProtectedRoute`.

## Routing and protected pages (`App.tsx`, `ProtectedRoute.tsx`)
```tsx
<Route path="/boards" element={<ProtectedRoute><BoardsListPage /></ProtectedRoute>} />
```
`ProtectedRoute` reads `useAuth()`. While the silent-refresh check from
`AuthContext` is still running (`loading`), it renders nothing — avoiding a
flash of the login page before we actually know whether the user has a
valid session. Once that resolves, it either renders the page or redirects
to `/login`.

## The board view (`BoardPage.tsx`)
Loads three things in parallel on mount: the board (with its columns and
cards), its members, and its recent activity. `canEdit` and `isOwner` are
computed once from `board.role` and used to show/hide "Add column", "Add
card", "Invite member", and delete buttons — using the same role-rank logic
as the server (`client/src/permissions.ts`, intentionally a small duplicate
of `server/src/middleware/permissions.ts`: the server is always the real
enforcement point; this copy only decides what the UI shows).

### Drag-and-drop, step by step
1. Each column is a **droppable** area (`useDroppable`) wrapping a
   **sortable list** (`SortableContext`) of its cards.
2. Each card is a **sortable item** (`useSortable`) — it gets drag listeners
   and a `transform` style that dnd-kit updates live while dragging.
3. On drop, `handleDragEnd` in `BoardPage.tsx`:
   - Finds which column the dragged card came from.
   - Finds which column it landed in — either dropped directly on a column
     (goes to the end) or on top of another card (goes to that card's spot).
   - Updates the local `board` state **immediately** (optimistic UI — no
     waiting on the network to see the card move).
   - Sends `PATCH /api/cards/:cardId { columnId, position }` in the
     background. If that fails, it re-fetches the board to show the real
     state instead of leaving the UI wrong.
4. A `PointerSensor` with `activationConstraint: { distance: 8 }` makes
   drag only start after an 8px pointer move — otherwise a plain click on a
   card's "×" delete button would also be captured as a drag.

### A known simplification
When a card moves, only *that* card's `position` is sent to the server —
the positions of other cards already in the destination column aren't
renumbered in the database (they're reordered correctly in memory and
displayed correctly on screen, but two cards could technically end up with
duplicate `position` values over many moves). This was a deliberate
scope cut to keep the card-move logic easy to read; a future step could
renumber the whole column on every move if gaps become a real problem.

## Manually verified (real browser, via Playwright against Edge)
1. Registered a new user through the UI.
2. Created a board, redirected straight to it.
3. Added two columns ("To Do", "Done") and one card ("Write docs") in "To Do".
4. Dragged the card from "To Do" to "Done" with real mouse-down/move/up
   events.
5. **Reloaded the page** — the card was still in "Done", proving the move
   was persisted server-side, not just a local UI change.
6. The activity sidebar showed, in order: `column created` ×2,
   `card created`, `card moved` — matching Step 4's audit log.
7. Checked the browser console for errors: the only entries were expected
   401s from the pre-login silent-refresh attempt (doubled by React
   StrictMode running effects twice in development) — no real failures.

## What's next
With the core app working end-to-end locally, the remaining features from
the original plan are: Socket.IO for live multi-user updates (so a second
browser tab/user sees changes instantly instead of needing a reload), and
eventually deploying the API to Render with a managed Postgres/Redis.
