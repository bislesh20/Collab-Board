# Step 4: Boards, Columns, and Cards REST API

## Goal
Build the actual Kanban data layer on top of auth: create boards, add
columns and cards, move cards around (drag-and-drop persistence), manage
who can access a board and with what role, and keep an audit trail.

## Route layout
Three routers, each mounted in `src/index.ts`:

| Router                        | Mounted at      | Handles                                      |
|--------------------------------|------------------|-------------------------------------------------|
| `boardsRouter` (`routes/boards.ts`)     | `/api/boards`   | Board CRUD, members, activity log, creating columns |
| `columnsRouter` (`routes/columns.ts`)   | `/api/columns`  | Renaming/deleting a column, creating cards     |
| `cardsRouter` (`routes/cards.ts`)       | `/api/cards`    | Editing, moving, and deleting a card           |

Every route starts with `router.use(requireAuth)` — the same middleware from
Step 3 — so none of this is reachable without a valid access token.

## Role-based permissions
A board has members (`board_members` table from Step 2), each with a role:
`owner` > `editor` > `viewer`. `src/middleware/permissions.ts` has the whole
permission system in ~25 lines:

```ts
const ROLE_RANK: Record<BoardRole, number> = { viewer: 0, editor: 1, owner: 2 };

export function hasAtLeastRole(role: BoardRole, minRole: BoardRole) {
  return ROLE_RANK[role] >= ROLE_RANK[minRole];
}
```
Every write route looks up the caller's role and checks it before touching
the database:
```ts
const role = await getBoardRole(boardId, req.user!.userId);
if (!role) return res.status(404).json({ error: "Board not found" });
if (!hasAtLeastRole(role, "editor")) {
  return res.status(403).json({ error: "You don't have permission to edit this board" });
}
```

### Why 404 for non-members, but 403 for members without enough permission?
If a board exists but you're not on it, returning 403 ("forbidden") would
confirm to anyone guessing board IDs that the board exists. Returning 404
("not found") treats a board you can't see as if it doesn't exist at all —
a well-known pattern for not leaking information through error codes. Once
you *are* a member, a 403 is fine: you already know the board exists, you
just lack permission for that specific action.

### Columns and cards don't have their own role
A column or card isn't owned by a user directly — permissions always come
from the *board* it belongs to. `getBoardIdForColumn()` and
`getBoardIdForCard()` walk up the relationship (card → column → board) so
every route can reuse the same `getBoardRole()` check:
```ts
export async function getBoardIdForCard(cardId: string) {
  const card = await db.query.cards.findFirst({ where: eq(cards.id, cardId) });
  if (!card) return null;
  return getBoardIdForColumn(card.columnId);
}
```

## Board endpoints
| Method & path                         | Who          | Does                                             |
|------------------------------------------|---------------|-----------------------------------------------------|
| `GET /api/boards`                        | any logged-in user | Lists boards the caller is a member of, with their role on each. |
| `POST /api/boards`                       | any logged-in user | Creates a board; the creator becomes its `owner`. |
| `GET /api/boards/:boardId`               | member        | Full board detail: columns, each with its cards, in order. |
| `PATCH /api/boards/:boardId`             | editor+       | Rename the board. |
| `DELETE /api/boards/:boardId`            | owner         | Delete the board (cascades to columns/cards/members). |
| `GET /api/boards/:boardId/activity`      | member        | Last 50 audit log entries, newest first. |
| `GET /api/boards/:boardId/members`       | member        | List members and their roles. |
| `POST /api/boards/:boardId/members`      | owner         | Add a member by email with role `editor` or `viewer`. |
| `PATCH /api/boards/:boardId/members/:userId` | owner     | Change a member's role (the owner's own role can't be changed). |
| `DELETE /api/boards/:boardId/members/:userId` | owner    | Remove a member (the owner can't remove themselves this way). |
| `POST /api/boards/:boardId/columns`      | editor+       | Create a column, appended to the end. |

## Column endpoints
| Method & path                     | Who     | Does                                   |
|--------------------------------------|----------|-------------------------------------------|
| `PATCH /api/columns/:columnId`       | editor+  | Rename and/or change `position`.       |
| `DELETE /api/columns/:columnId`      | editor+  | Delete a column (cascades to its cards). |
| `POST /api/columns/:columnId/cards`  | editor+  | Create a card, appended to the end of that column. |

## Card endpoints — this is how drag-and-drop gets saved
| Method & path                | Who     | Does                                                      |
|---------------------------------|----------|----------------------------------------------------------------|
| `PATCH /api/cards/:cardId`      | editor+  | Edit `title`/`description`, and/or move the card by setting `columnId`/`position`. |
| `DELETE /api/cards/:cardId`     | editor+  | Delete a card.                                              |

A single `PATCH` endpoint handles both "rename this card" and "I dragged
this card to another column" — moving is just changing which column a card
belongs to and where in that column's order it sits:
```json
PATCH /api/cards/abc123
{ "columnId": "done-column-id", "position": 0 }
```
There's a guard against a tampered request moving a card into a column that
belongs to a *different* board (`getBoardIdForColumn` is checked against the
card's current board before the update is applied).

## Transactions: creating a board
Creating a board actually requires two inserts — the board row, and a
`board_members` row making the creator its owner. If the server crashed
between those two inserts, we'd have an ownerless, inaccessible board. We
wrap both in `db.transaction()` so either both succeed or neither does:
```ts
const board = await db.transaction(async (tx) => {
  const [created] = await tx.insert(boards).values(...).returning();
  await tx.insert(boardMembers).values({ boardId: created.id, userId, role: "owner" });
  return created;
});
```

## Activity log
`src/utils/activityLog.ts` is a one-function helper: `logActivity(boardId,
userId, action, details)` inserts a row into `activity_logs`. It's called
after board renames, member additions, column creation, and every card
create/move/update/delete — one line added at the end of each handler,
rather than a separate event system. `GET /api/boards/:boardId/activity`
joins it with `users` to show *who* did *what*, e.g.
`{"action":"card.moved","userName":"Test User","details":"{\"title\":\"Write docs\"}"}`.

## Manually verified
With the server running:
1. Logged in, created a board → became its `owner`.
2. Created two columns ("To Do", "Done") and a card in "To Do".
3. `GET /api/boards/:id` returned the board with both columns, each
   containing its cards in position order.
4. `PATCH /api/cards/:id` with a new `columnId` moved the card — confirmed
   by re-fetching the board and seeing it under "Done".
5. Registered a second user, added them as a `viewer` via
   `POST /api/boards/:id/members`.
6. The viewer could `GET` the board (200) but got **403** trying to
   `POST` a column.
7. A third, unrelated user got **404** trying to `GET` the same board —
   confirming non-members can't even confirm the board exists.
8. The activity log showed, in order: `column.created` ×2, `card.created`,
   `card.moved`, `member.added`.

## What's next
Step 5 adds the React frontend: login/register forms, a board list, and a
drag-and-drop board view that talks to this API.
