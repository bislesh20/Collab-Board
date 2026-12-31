import { Router } from "express";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { cards } from "../db/schema.js";
import { requireAuth } from "../middleware/auth.js";
import { getBoardIdForCard, getBoardIdForColumn, getBoardRole, hasAtLeastRole } from "../middleware/permissions.js";
import { logActivity } from "../utils/activityLog.js";
import { notifyBoardChanged } from "../utils/notifyBoardChanged.js";

export const cardsRouter = Router();
cardsRouter.use(requireAuth);

// Used both for editing a card's text and for drag-and-drop: moving a card
// to a new column and/or position is just a PATCH with `columnId`/`position`.
const updateCardSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(5000).optional(),
  columnId: z.string().uuid().optional(),
  position: z.number().int().min(0).optional(),
});

cardsRouter.patch("/:cardId", async (req, res) => {
  const boardId = await getBoardIdForCard(req.params.cardId);
  if (!boardId) return res.status(404).json({ error: "Card not found" });

  const role = await getBoardRole(boardId, req.user!.userId);
  if (!role || !hasAtLeastRole(role, "editor")) {
    return res.status(403).json({ error: "You don't have permission to edit this board" });
  }

  const parsed = updateCardSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }

  if (parsed.data.columnId) {
    // Guard against moving a card into a column on a *different* board by
    // tampering with the request body.
    const targetBoardId = await getBoardIdForColumn(parsed.data.columnId);
    if (targetBoardId !== boardId) {
      return res.status(400).json({ error: "Target column is not on this board" });
    }
  }

  const [updated] = await db
    .update(cards)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(cards.id, req.params.cardId))
    .returning();

  const action = parsed.data.columnId ? "card.moved" : "card.updated";
  await logActivity(boardId, req.user!.userId, action, { title: updated.title });
  notifyBoardChanged(req, boardId);

  res.json(updated);
});

cardsRouter.delete("/:cardId", async (req, res) => {
  const boardId = await getBoardIdForCard(req.params.cardId);
  if (!boardId) return res.status(404).json({ error: "Card not found" });

  const role = await getBoardRole(boardId, req.user!.userId);
  if (!role || !hasAtLeastRole(role, "editor")) {
    return res.status(403).json({ error: "You don't have permission to edit this board" });
  }

  const [card] = await db.select().from(cards).where(eq(cards.id, req.params.cardId));
  await db.delete(cards).where(eq(cards.id, req.params.cardId));

  await logActivity(boardId, req.user!.userId, "card.deleted", { title: card?.title });
  notifyBoardChanged(req, boardId);
  res.status(204).send();
});
