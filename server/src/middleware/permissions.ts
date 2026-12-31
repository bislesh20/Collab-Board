import { eq, and } from "drizzle-orm";
import { db } from "../db/index.js";
import { boardMembers, columns, cards } from "../db/schema.js";

export type BoardRole = "viewer" | "editor" | "owner";

// Higher number = more permissions. Used to answer "is this role at least
// as powerful as that one?" without a chain of if/else statements.
const ROLE_RANK: Record<BoardRole, number> = { viewer: 0, editor: 1, owner: 2 };

export function hasAtLeastRole(role: BoardRole, minRole: BoardRole): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[minRole];
}

// Returns the current user's role on a board, or null if they're not a
// member of it at all (in which case the board should behave as if it
// doesn't exist, from their point of view — see the 404s in boards.ts).
export async function getBoardRole(boardId: string, userId: string): Promise<BoardRole | null> {
  const membership = await db.query.boardMembers.findFirst({
    where: and(eq(boardMembers.boardId, boardId), eq(boardMembers.userId, userId)),
  });
  return membership?.role ?? null;
}

// Columns and cards don't have a role of their own — permissions are always
// checked against the board they belong to. These two helpers walk from a
// column/card id up to its board id so routes can reuse getBoardRole().
export async function getBoardIdForColumn(columnId: string): Promise<string | null> {
  const column = await db.query.columns.findFirst({ where: eq(columns.id, columnId) });
  return column?.boardId ?? null;
}

export async function getBoardIdForCard(cardId: string): Promise<string | null> {
  const card = await db.query.cards.findFirst({ where: eq(cards.id, cardId) });
  if (!card) return null;
  return getBoardIdForColumn(card.columnId);
}
